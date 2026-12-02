import "server-only";
import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { prisma } from "./db";
import { HttpError } from "./http";
import { audit } from "./audit";
import { emailAvailable, sendEmail, verificationCodeEmail } from "./email";

/*
 * Email verification for email + password sign-ups.
 *
 * A 6-digit code is emailed; only its hash is stored. Each code works for
 * 15 minutes and allows 5 wrong guesses. A new code can be requested after
 * 60 seconds, at most 6 times an hour. Until the code is entered the account
 * can sign in but only sees the "verify your email" page.
 *
 * Google/Apple accounts and accounts from before this feature are verified.
 * If email can't be sent on this server at all, sign-ups aren't held back.
 */

const CODE_MINUTES = 15;
const MAX_ATTEMPTS = 5;
const RESEND_AFTER_S = 60;
const MAX_PER_HOUR = 6;

const hash = (code: string) => createHash("sha256").update(`totalio-email-code:${code}`).digest("hex");
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Whether new sign-ups need to verify (email can be delivered, or we're in development). */
export function verificationRequired(): boolean {
  return emailAvailable();
}

/**
 * Emails a new code. With "onlyIfNone", does nothing when a usable code was
 * sent recently (used when the verify page opens). Returns seconds until
 * another code may be requested.
 */
export async function sendVerificationCode(userId: string, opts: { onlyIfNone?: boolean } = {}): Promise<{ sent: boolean; retryIn: number }> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, name: true, emailPending: true } });
  if (!user) throw new HttpError(404, "Account not found.");
  if (!user.emailPending) return { sent: false, retryIn: 0 };

  const now = Date.now();
  const recent = await prisma.emailCode.findMany({
    where: { userId, createdAt: { gte: new Date(now - 3_600_000) } },
    orderBy: { createdAt: "desc" },
  });
  const last = recent[0];
  const wait = last ? Math.max(0, Math.ceil((last.createdAt.getTime() + RESEND_AFTER_S * 1000 - now) / 1000)) : 0;
  if (opts.onlyIfNone && last && !last.usedAt && last.expiresAt.getTime() > now && last.attempts < MAX_ATTEMPTS) {
    return { sent: false, retryIn: wait };
  }
  if (wait > 0) throw new HttpError(429, `Please wait ${wait} seconds before asking for a new code.`, { retryIn: wait });
  if (recent.length >= MAX_PER_HOUR) throw new HttpError(429, "Too many codes requested. Please try again in an hour.");

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await prisma.emailCode.create({ data: { userId, codeHash: hash(code), expiresAt: new Date(now + CODE_MINUTES * 60_000) } });
  try {
    await sendEmail({ to: user.email, ...verificationCodeEmail({ name: user.name, code, minutes: CODE_MINUTES }) });
  } catch (e) {
    console.error("[verify-email] could not send:", (e as Error).message);
    throw new HttpError(502, "We couldn't send the email right now. Please try again in a minute.");
  }
  await audit({ userId, actor: "user", action: "auth.verify_sent", summary: "Sent an email verification code" });
  return { sent: true, retryIn: RESEND_AFTER_S };
}

const codeSchema = z.object({ code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code from the email") });

/** Checks the code; on success the account is verified. */
export async function verifyEmailCode(userId: string, input: unknown): Promise<void> {
  const { code } = codeSchema.parse(input);
  const row = await prisma.emailCode.findFirst({ where: { userId, usedAt: null }, orderBy: { createdAt: "desc" } });
  if (!row || row.expiresAt.getTime() < Date.now() || row.attempts >= MAX_ATTEMPTS) {
    throw new HttpError(400, "This code has expired. Ask for a new one below.");
  }
  if (!same(row.codeHash, hash(code))) {
    await prisma.emailCode.update({ where: { id: row.id }, data: { attempts: { increment: 1 } } });
    const left = MAX_ATTEMPTS - row.attempts - 1;
    throw new HttpError(400, left > 0 ? `That code isn't right. ${left} ${left === 1 ? "try" : "tries"} left.` : "Too many wrong tries. Ask for a new code below.");
  }
  await prisma.$transaction([
    prisma.emailCode.update({ where: { id: row.id }, data: { usedAt: new Date() } }),
    prisma.emailCode.deleteMany({ where: { userId, usedAt: null } }),
    prisma.user.update({ where: { id: userId }, data: { emailPending: false } }),
  ]);
  await audit({ userId, actor: "user", action: "auth.verified", summary: "Confirmed the email address" });
}
