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

/* Sign-up before the account exists ------------------------------------------
 *
 * Email sign-ups are held as a PendingSignup (name, email, password hash and
 * a hashed code) until the code is entered. Only then is the user created
 * and signed in, so fake addresses never become accounts. Pending sign-ups
 * expire after 24 hours.
 */

const PENDING_HOURS = 24;

const pendingEmailSchema = z.object({ email: z.string().trim().toLowerCase().email("Enter a valid email address").max(254) });

/** Sends the email; a failure is reported to the person instead of being hidden. */
async function deliver(to: string, name: string, code: string) {
  try {
    await sendEmail({ to, ...verificationCodeEmail({ name, code, minutes: CODE_MINUTES }) });
  } catch (e) {
    console.error("[signup] verification email failed:", (e as Error).message);
    throw new HttpError(502, "We couldn't send the verification email. Please check the address and try again in a minute.");
  }
}

/** Starts (or restarts) an email sign-up: stores it as pending and emails a code. */
export async function startPendingSignup(data: { email: string; name: string; passwordHash: string }) {
  const now = Date.now();
  // Tidy up abandoned sign-ups.
  await prisma.pendingSignup.deleteMany({ where: { createdAt: { lt: new Date(now - PENDING_HOURS * 3_600_000) } } }).catch(() => {});

  const existing = await prisma.pendingSignup.findUnique({ where: { email: data.email } });
  if (existing) {
    const wait = Math.ceil((existing.lastSentAt.getTime() + RESEND_AFTER_S * 1000 - now) / 1000);
    if (wait > 0) {
      // Signing up again straight away: keep the code already sent, just update the details.
      await prisma.pendingSignup.update({ where: { id: existing.id }, data: { name: data.name, passwordHash: data.passwordHash } });
      return { email: data.email, retryIn: wait };
    }
  }
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const fields = {
    name: data.name,
    passwordHash: data.passwordHash,
    codeHash: hash(code),
    expiresAt: new Date(now + CODE_MINUTES * 60_000),
    attempts: 0,
    lastSentAt: new Date(now),
  };
  await prisma.pendingSignup.upsert({
    where: { email: data.email },
    create: { email: data.email, ...fields, sends: 1 },
    update: { ...fields, sends: { increment: 1 } },
  });
  await deliver(data.email, data.name, code);
  return { email: data.email, retryIn: RESEND_AFTER_S };
}

/** "Send a new code" on the verify page (before the account exists). */
export async function resendPendingSignup(input: unknown) {
  const { email } = pendingEmailSchema.parse(input);
  const row = await prisma.pendingSignup.findUnique({ where: { email } });
  if (!row) throw new HttpError(404, "This sign-up has expired. Please sign up again.");
  const now = Date.now();
  const wait = Math.ceil((row.lastSentAt.getTime() + RESEND_AFTER_S * 1000 - now) / 1000);
  if (wait > 0) throw new HttpError(429, `Please wait ${wait} seconds before asking for a new code.`, { retryIn: wait });
  const inLastHour = now - row.lastSentAt.getTime() < 3_600_000;
  if (inLastHour && row.sends >= MAX_PER_HOUR) throw new HttpError(429, "Too many codes requested. Please try again in an hour.");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await prisma.pendingSignup.update({
    where: { id: row.id },
    data: {
      codeHash: hash(code),
      expiresAt: new Date(now + CODE_MINUTES * 60_000),
      attempts: 0,
      lastSentAt: new Date(now),
      sends: inLastHour ? { increment: 1 } : 1,
    },
  });
  await deliver(email, row.name, code);
  return { sent: true, retryIn: RESEND_AFTER_S };
}

/** Checks the code; on success creates the account and returns its id (the caller signs it in). */
export async function completePendingSignup(input: unknown): Promise<string> {
  const { email } = pendingEmailSchema.parse(input);
  const { code } = codeSchema.parse(input);
  const row = await prisma.pendingSignup.findUnique({ where: { email } });
  if (!row) throw new HttpError(404, "This sign-up has expired. Please sign up again.");
  if (row.expiresAt.getTime() < Date.now() || row.attempts >= MAX_ATTEMPTS) {
    throw new HttpError(400, "This code has expired. Ask for a new one below.");
  }
  if (!same(row.codeHash, hash(code))) {
    await prisma.pendingSignup.update({ where: { id: row.id }, data: { attempts: { increment: 1 } } });
    const left = MAX_ATTEMPTS - row.attempts - 1;
    throw new HttpError(400, left > 0 ? `That code isn't right. ${left} ${left === 1 ? "try" : "tries"} left.` : "Too many wrong tries. Ask for a new code below.");
  }
  const { createUserTx } = await import("./accounts");
  const user = await prisma.$transaction(async (tx) => {
    const { user } = await createUserTx(tx, { email: row.email, name: row.name, passwordHash: row.passwordHash });
    await tx.pendingSignup.delete({ where: { id: row.id } });
    return user;
  });
  await audit({ userId: user.id, actor: "user", action: "auth.signup", summary: "Created the account with email and password (email confirmed with a code)" });
  return user.id;
}
