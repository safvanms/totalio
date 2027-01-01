import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { conflict, HttpError } from "./http";
import { dummyHash, hashPassword, verifyPassword } from "./password";
import { endOtherSessions, endSession, forgetSessionLookups, startSession, withToken, type SessionUser } from "./auth";
import { audit, quote } from "./audit";
import { assertSignInsOpen } from "./site-controls";
import { changePasswordSchema, deleteAccountSchema, loginSchema, nameSchema, signupSchema } from "@/lib/validation";

/**
 * Given to every new account (not demo accounts, which load the sample data). Users can rename or delete them.
 * There is no "Savings" category: saving isn't spending, so it has its own place (Budgets › Savings).
 */
const STARTER_CATEGORIES = [
  { code: "C1", name: "Electricity", icon: "zap", color: "#f2a600", description: "Electricity bills" },
  { code: "C2", name: "Food and Drinks", icon: "utensils", color: "#ee7fac", description: "Groceries, restaurants and snacks" },
  { code: "C3", name: "Shopping", icon: "shopping-bag", color: "#257de0", description: "Clothes, gadgets and other purchases" },
];

const MAX_FAILED = 5;
const LOCK_MINUTES = 15;

export function signupsAllowed() {
  return (process.env.ALLOW_SIGNUPS ?? "true").toLowerCase() !== "false";
}

/**
 * Creates a user inside a transaction, honouring ALLOW_SIGNUPS. The very
 * first account also takes ownership of data that existed before accounts
 * were introduced. Used by email sign-up and by Google/Apple sign-up.
 */
export async function createUserTx(
  tx: Prisma.TransactionClient,
  data: { email: string; name: string; passwordHash: string | null; emailPending?: boolean },
) {
  const userCount = await tx.user.count({ where: { isDemo: false } });
  if (userCount > 0 && !signupsAllowed()) throw new HttpError(403, "New sign-ups are closed on this site.");
  if (await tx.user.findUnique({ where: { email: data.email } })) {
    throw conflict("An account with this email already exists. Try signing in instead.");
  }
  const user = await tx.user.create({ data });
  let claimed = 0;
  if (userCount === 0) {
    const c = await tx.category.updateMany({ where: { userId: null }, data: { userId: user.id } });
    const e = await tx.expense.updateMany({ where: { userId: null }, data: { userId: user.id } });
    await tx.setting.updateMany({ where: { userId: null }, data: { userId: user.id } });
    claimed = c.count + e.count;
  }
  // A fresh account starts with a few everyday categories (ledgers in Business) instead of an empty list.
  if (!(await tx.category.count({ where: { userId: user.id } }))) {
    await tx.category.createMany({ data: STARTER_CATEGORIES.map((c) => ({ ...c, userId: user.id, type: "NORMAL" })) });
  }
  return { user, claimed };
}

/** Email + password sign-up; signs the new account in. */
export async function signup(input: unknown): Promise<(SessionUser & { claimed: number; token?: string }) | { pending: true; email: string; retryIn: number }> {
  const data = signupSchema.parse(input);
  await assertSignInsOpen();
  const passwordHash = await hashPassword(data.password);
  const { verificationRequired, startPendingSignup } = await import("./verify-email");
  if (verificationRequired()) {
    // No account yet: it's created only when the emailed code is entered (see verify-email.ts).
    const userCount = await prisma.user.count({ where: { isDemo: false } });
    if (userCount > 0 && !signupsAllowed()) throw new HttpError(403, "New sign-ups are closed on this site.");
    if (await prisma.user.findUnique({ where: { email: data.email }, select: { id: true } })) {
      throw conflict("An account with this email already exists. Try signing in instead.");
    }
    const r = await startPendingSignup({ email: data.email, name: data.name, passwordHash });
    return { pending: true as const, email: r.email, retryIn: r.retryIn };
  }

  // Email can't be sent on this server: create the account straight away.
  const result = await prisma.$transaction((tx) => createUserTx(tx, { email: data.email, name: data.name, passwordHash }));
  const token = await startSession(result.user.id, { method: "signup" });
  await audit({ userId: result.user.id, actor: "user", action: "auth.signup", summary: "Created the account with email and password" });
  const u = result.user;
  return withToken({ id: u.id, email: u.email, name: u.name, viaAdmin: false, isDemo: false, claimed: result.claimed }, token);
}

const INVALID = "Incorrect email or password.";

/** Checks a password; accounts without one (Google/Apple only) never match, in the same time. */
async function checkPassword(password: string, hash: string | null): Promise<boolean> {
  if (!hash) {
    await verifyPassword(password, await dummyHash());
    return false;
  }
  return verifyPassword(password, hash);
}

export async function login(input: unknown): Promise<SessionUser & { token?: string }> {
  const { email, password } = loginSchema.parse(input);
  await assertSignInsOpen();
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    await verifyPassword(password, await dummyHash()); // same timing as a real check
    throw new HttpError(401, INVALID);
  }
  if (user.suspended) {
    // Only revealed after the password is verified, so it can't be used to probe emails.
    if (await checkPassword(password, user.passwordHash)) {
      await audit({ userId: user.id, actor: "user", action: "auth.login_blocked", summary: "Sign-in refused: the account is suspended" });
      throw new HttpError(403, "This account has been suspended. Contact the site administrator.");
    }
    throw new HttpError(401, INVALID);
  }
  if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
    const mins = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60_000);
    await audit({ userId: user.id, actor: "user", action: "auth.login_blocked", summary: `Sign-in refused: locked for ${mins} more minute${mins === 1 ? "" : "s"}` });
    throw new HttpError(429, `Too many failed attempts. Try again in ${mins} minute${mins === 1 ? "" : "s"}.`);
  }
  if (!(await checkPassword(password, user.passwordHash))) {
    const failed = user.failedLogins + 1;
    await audit({
      userId: user.id,
      actor: "user",
      action: "auth.login_failed",
      summary:
        failed >= MAX_FAILED
          ? `Failed sign-in (wrong password); account locked for ${LOCK_MINUTES} minutes after ${MAX_FAILED} attempts`
          : `Failed sign-in (wrong password), attempt ${failed} of ${MAX_FAILED}`,
    });
    await prisma.user.update({
      where: { id: user.id },
      data:
        failed >= MAX_FAILED
          ? { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) }
          : { failedLogins: failed },
    });
    throw new HttpError(
      401,
      failed >= MAX_FAILED ? `Too many failed attempts. Try again in ${LOCK_MINUTES} minutes.` : INVALID,
    );
  }
  if (user.failedLogins || user.lockedUntil) {
    await prisma.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null } });
  }
  const token = await startSession(user.id, { method: "password" });
  await audit({ userId: user.id, actor: "user", action: "auth.login", summary: "Signed in with email and password" });
  return withToken({ id: user.id, email: user.email, name: user.name, viaAdmin: false, isDemo: user.isDemo }, token);
}

export async function updateName(user: SessionUser, input: unknown): Promise<SessionUser> {
  const name = nameSchema.parse((input as { name?: unknown })?.name);
  const u = await prisma.user.update({ where: { id: user.id }, data: { name } });
  if (name !== user.name) {
    await audit({ userId: user.id, action: "account.name", summary: `Changed name from ${quote(user.name)} to ${quote(name)}`, details: { changes: [{ field: "name", from: user.name, to: name }] } });
  }
  return { id: u.id, email: u.email, name: u.name, viaAdmin: user.viaAdmin, isDemo: user.isDemo };
}

/**
 * Changes the password and signs out every other device. Accounts that only
 * use Google/Apple have no password yet, so they can set one without it.
 */
export async function changePassword(user: SessionUser, input: unknown) {
  const { currentPassword, newPassword } = changePasswordSchema.parse(input);
  const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  if (row.passwordHash) {
    if (!currentPassword) throw new HttpError(400, "Enter your current password.");
    if (!(await verifyPassword(currentPassword, row.passwordHash))) {
      throw new HttpError(400, "Your current password is incorrect.");
    }
  }
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(newPassword) } });
  await endOtherSessions(user.id);
  await audit({
    userId: user.id,
    action: "account.password",
    summary: `${row.passwordHash ? "Changed" : "Set"} the password; signed out on other devices`,
  });
}

export async function signOutEverywhereElse(user: SessionUser) {
  await endOtherSessions(user.id);
  await audit({ userId: user.id, action: "auth.signout_others", summary: "Signed out on all other devices" });
}

/**
 * Permanently deletes the account and all of its data. Confirmed with the
 * password, or (for Google/Apple-only accounts) by typing the email.
 */
export async function deleteAccount(user: SessionUser, input: unknown) {
  const { password, confirmEmail } = deleteAccountSchema.parse(input);
  const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  if (row.passwordHash) {
    if (!password || !(await verifyPassword(password, row.passwordHash))) throw new HttpError(400, "Your password is incorrect.");
  } else if ((confirmEmail ?? "").trim().toLowerCase() !== row.email) {
    throw new HttpError(400, "Type your email address to confirm.");
  }
  await purgeUser(user.id, { deletedBy: "user" });
  await endSession();
}

/**
 * Deletes a user and everything they own, in one transaction.
 * With `deletedBy`, a DeletedAccount record (who it was, never their data) is kept for /admin.
 * Demo accounts are never recorded.
 */
export async function purgeUser(userId: string, record?: { deletedBy: "user" | "admin" }) {
  const keep = record ? await deletedAccountRecord(userId, record.deletedBy) : null;
  await prisma.$transaction([
    ...(keep ? [prisma.deletedAccount.create({ data: keep })] : []),
    prisma.categoryDependency.deleteMany({ where: { category: { userId } } }),
    prisma.expense.deleteMany({ where: { userId } }),
    prisma.category.deleteMany({ where: { userId } }),
    prisma.setting.deleteMany({ where: { userId } }),
    prisma.cashEntry.deleteMany({ where: { userId } }),
    prisma.loanEntry.deleteMany({ where: { userId } }),
    prisma.auditLog.deleteMany({ where: { userId } }),
    prisma.user.delete({ where: { id: userId } }),
  ]);
  forgetSessionLookups();
}

async function deletedAccountRecord(userId: string, deletedBy: "user" | "admin"): Promise<Prisma.DeletedAccountCreateInput | null> {
  const u = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      email: true,
      name: true,
      isDemo: true,
      passwordHash: true,
      createdAt: true,
      lastLoginAt: true,
      paidUntil: true,
      expensesAdded: true,
      lastLoginCountry: true,
      lastLoginCity: true,
      oauthAccounts: { select: { provider: true }, orderBy: { createdAt: "asc" }, take: 1 },
      _count: { select: { payments: true } },
    },
  });
  if (!u || u.isDemo) return null;
  const provider = u.oauthAccounts[0]?.provider;
  return {
    userId,
    email: u.email,
    name: u.name,
    deletedBy,
    signedUpAt: u.createdAt,
    lastLoginAt: u.lastLoginAt,
    method: u.passwordHash ? "password" : provider === "google" || provider === "apple" ? provider : null,
    expensesAdded: u.expensesAdded,
    everPaid: !!u.paidUntil || u._count.payments > 0,
    country: u.lastLoginCountry,
    city: u.lastLoginCity,
  };
}
