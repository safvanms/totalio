import "server-only";
import { randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { prisma } from "./db";
import { HttpError } from "./http";
import { hashPassword } from "./password";
import { forgetSessionLookups, sha256, startSession } from "./auth";
import { baseUrl } from "./oauth";
import { resetPasswordEmail, sendEmail } from "./email";
import { audit } from "./audit";
import { forgotPasswordSchema, resetPasswordSchema } from "@/lib/validation";

/*
 * "Forgot password"
 *  - The emailed token is random (256 bits); only its SHA-256 is stored.
 *  - Links expire after an hour and work once; using one cancels the others.
 *  - The request always gets the same answer, so it can't reveal whether an
 *    email is registered. Limits per hour: 3 reset emails per account, and
 *    10 reset emails requested from one IP address.
 *  - Resetting clears any sign-in lockout, signs out every device and signs
 *    this browser in.
 */
const LINK_MINUTES = 60;
const PER_ACCOUNT_PER_HOUR = 3;
const PER_IP_PER_HOUR = 10;

/** "jo***@gmail.com": enough to recognise in the logs without storing the address. */
const mask = (email: string) => email.replace(/^(.{0,2})[^@]*/, "$1***");

async function clientIp(): Promise<string> {
  const h = await headers();
  return (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "local").trim().slice(0, 64) || "local";
}

export async function requestPasswordReset(req: Request, input: unknown): Promise<void> {
  const { email } = forgotPasswordSchema.parse(input);
  const ip = await clientIp();
  const hourAgo = new Date(Date.now() - 3_600_000);

  if ((await prisma.passwordReset.count({ where: { requestedIp: ip, createdAt: { gte: hourAgo } } })) >= PER_IP_PER_HOUR) {
    console.warn(`[forgot-password] blocked: too many requests from ${ip}`);
    throw new HttpError(429, "Too many requests. Please try again in an hour.");
  }

  const user = await prisma.user.findUnique({ where: { email }, select: { id: true, name: true, email: true, suspended: true, isDemo: true } });
  // Same answer to the visitor either way; the server log says why nothing was sent.
  if (!user || user.suspended || user.isDemo) {
    console.info(`[forgot-password] no email sent to ${mask(email)}: ${!user ? "no account with this email" : user.suspended ? "account suspended" : "demo account"}`);
    return;
  }
  if ((await prisma.passwordReset.count({ where: { userId: user.id, createdAt: { gte: hourAgo } } })) >= PER_ACCOUNT_PER_HOUR) {
    console.info(`[forgot-password] no email sent to ${mask(email)}: limit of ${PER_ACCOUNT_PER_HOUR} per hour reached`);
    return;
  }

  const token = randomBytes(32).toString("base64url");
  await prisma.passwordReset.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  await prisma.passwordReset.create({
    data: { userId: user.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + LINK_MINUTES * 60_000), requestedIp: ip },
  });

  const link = `${await baseUrl(req)}/reset-password?token=${encodeURIComponent(token)}`;
  await audit({ userId: user.id, actor: "user", action: "auth.reset_requested", summary: "Requested a password reset email" });
  try {
    await sendEmail({ to: user.email, ...resetPasswordEmail({ name: user.name, link, minutes: LINK_MINUTES }) });
    console.info(`[forgot-password] email accepted by the provider for ${mask(user.email)}`);
  } catch (e) {
    // Don't reveal delivery problems to the requester; the server log has the details.
    console.error(`[forgot-password] email to ${mask(user.email)} FAILED:`, (e as Error).message);
  }
}

async function findValid(token: string) {
  const row = await prisma.passwordReset.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: { select: { id: true, email: true, suspended: true } } },
  });
  if (!row || row.usedAt || row.expiresAt.getTime() < Date.now() || row.user.suspended) return null;
  return row;
}

/** For the reset page: is this link still usable? (and for whom) */
export async function checkResetToken(token: string | undefined): Promise<{ valid: boolean; email?: string }> {
  if (!token || token.length < 20 || token.length > 200) return { valid: false };
  const row = await findValid(token);
  return row ? { valid: true, email: row.user.email } : { valid: false };
}

/** Returns the new session token for the mobile app (undefined for the website, which gets a cookie). */
export async function resetPassword(input: unknown): Promise<string | undefined> {
  const { token, newPassword } = resetPasswordSchema.parse(input);
  // Resetting signs the person in, so it waits while the admin has paused sign-ins (the link stays valid).
  await (await import("./site-controls")).assertSignInsOpen();
  const row = await findValid(token);
  if (!row) throw new HttpError(400, "This reset link is invalid or has expired. Please request a new one.");
  const passwordHash = await hashPassword(newPassword);
  await prisma.$transaction([
    // Using a link sent to the inbox also proves the email address is real.
    prisma.user.update({ where: { id: row.userId }, data: { passwordHash, failedLogins: 0, lockedUntil: null, emailPending: false } }),
    prisma.passwordReset.update({ where: { id: row.id }, data: { usedAt: new Date() } }),
    prisma.passwordReset.deleteMany({ where: { userId: row.userId, usedAt: null } }),
    prisma.session.deleteMany({ where: { userId: row.userId } }),
  ]);
  forgetSessionLookups();
  const sessionToken = await startSession(row.userId, { method: "reset" });
  await audit({ userId: row.userId, actor: "user", action: "auth.reset_done", summary: "Reset the password with the emailed link; signed out everywhere else" });
  return sessionToken;
}
