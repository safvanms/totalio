import "server-only";
import { randomInt } from "node:crypto";
import { prisma } from "./db";
import { conflict, HttpError, notFound } from "./http";
import { hashPassword } from "./password";
import { forgetSessionLookups, startSession } from "./auth";
import { purgeUser } from "./accounts";
import { createBackup } from "./backup";
import { audit, quote } from "./audit";
import { getBilling, listPayments } from "./billing";
import {
  adminDeleteUserSchema,
  adminListQuerySchema,
  adminSetPasswordSchema,
  adminUpdateUserSchema,
} from "@/lib/validation";
import { sumMoney } from "@/lib/money";
import { utcToDateKey } from "@/lib/dates";
import type { AdminCategory, AdminPlanState, AdminSession, AdminUserDetail, AdminUserList, AdminUserRow } from "@/lib/admin-types";
import { FREE_DAYS, FREE_ENTRIES } from "@/lib/billing";

/** Active on at least this many different days in the last 14 = a frequent user. */
const FREQUENT_DAYS = 4;
/** Areas that count as using the app (not sign-ins or admin actions). */
const USE_AREAS = ["expense", "cash", "category", "settings", "data"];

const DAY = 86_400_000;
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

/** Per-user aggregates, computed with a handful of grouped queries. */
async function aggregates(userIds?: string[]) {
  const whereUser = userIds ? { userId: { in: userIds } } : { userId: { not: null } };
  const now = new Date();
  const since14 = new Date(now.getTime() - 14 * DAY);
  const [expenses, categories, sessions, settings, recentUse, lastUse, payments, business, vaults] = await Promise.all([
    prisma.expense.groupBy({ by: ["userId"], where: whereUser, _count: { _all: true }, _sum: { amount: true }, _max: { expenseDate: true } }),
    prisma.category.groupBy({ by: ["userId"], where: whereUser, _count: { _all: true } }),
    prisma.session.groupBy({
      by: ["userId"],
      where: { expiresAt: { gt: now }, viaAdmin: false, ...(userIds ? { userId: { in: userIds } } : {}) },
      _count: { _all: true },
      _max: { createdAt: true },
    }),
    prisma.setting.findMany({ where: whereUser, select: { userId: true, currency: true } }),
    // What people did in the app recently (one small row per change).
    prisma.auditLog.findMany({
      where: { createdAt: { gte: since14 }, actor: "user", area: { in: USE_AREAS }, ...(userIds ? { userId: { in: userIds } } : {}) },
      select: { userId: true, createdAt: true },
    }),
    prisma.auditLog.groupBy({
      by: ["userId"],
      where: { actor: "user", area: { in: USE_AREAS }, ...(userIds ? { userId: { in: userIds } } : {}) },
      _max: { createdAt: true },
    }),
    prisma.payment.groupBy({
      by: ["userId"],
      where: { status: "paid", provider: "razorpay", ...(userIds ? { userId: { in: userIds } } : {}) },
      _sum: { amount: true },
    }),
    // Accounts whose current access is Totalio Business.
    prisma.payment.findMany({
      where: { status: "paid", plan: "business", periodStart: { lte: now }, periodEnd: { gt: now }, ...(userIds ? { userId: { in: userIds } } : {}) },
      select: { userId: true },
      distinct: ["userId"],
    }),
    // End-to-end encrypted accounts (amounts and names can't be read).
    prisma.vault.findMany({ where: userIds ? { userId: { in: userIds } } : {}, select: { userId: true } }),
  ]);
  const index = <T extends { userId: string | null }>(rows: T[]) => new Map(rows.map((r) => [r.userId as string, r]));
  const days = new Map<string, Set<string>>();
  for (const r of recentUse) {
    let set = days.get(r.userId);
    if (!set) days.set(r.userId, (set = new Set()));
    set.add(r.createdAt.toISOString().slice(0, 10));
  }
  return {
    expenses: index(expenses),
    categories: index(categories),
    sessions: index(sessions),
    settings: index(settings),
    activeDays: new Map([...days].map(([k, v]) => [k, v.size])),
    lastUse: index(lastUse),
    paid: index(payments),
    business: new Set(business.map((b) => b.userId)),
    encrypted: new Set(vaults.map((v) => v.userId)),
  };
}

type UserBase = {
  id: string;
  email: string;
  name: string;
  suspended: boolean;
  lockedUntil: Date | null;
  createdAt: Date;
  lastLoginAt: Date | null;
  paidUntil: Date | null;
  trialEndedAt: Date | null;
  expensesAdded: number;
  emailPending: boolean;
};

function planOf(u: UserBase, expenseCount: number, now = Date.now()): AdminPlanState {
  if (u.paidUntil) return u.paidUntil.getTime() > now ? "subscribed" : "expired";
  const entries = Math.max(u.expensesAdded, expenseCount);
  const daysUsed = Math.floor((now - u.createdAt.getTime()) / DAY);
  return u.trialEndedAt || (daysUsed >= FREE_DAYS && entries >= FREE_ENTRIES) ? "limit" : "free";
}

const latest = (...ds: (Date | string | null | undefined)[]) => {
  const t = ds.map((d) => (d ? new Date(d).getTime() : 0)).reduce((a, b) => Math.max(a, b), 0);
  return t ? new Date(t).toISOString() : null;
};

function toRow(u: UserBase, agg: Awaited<ReturnType<typeof aggregates>>): AdminUserRow {
  const e = agg.expenses.get(u.id);
  const s = agg.sessions.get(u.id);
  const lastLoginAt = iso(u.lastLoginAt ?? s?._max.createdAt ?? null);
  return {
    planState: planOf(u, e?._count._all ?? 0),
    paidUntil: iso(u.paidUntil),
    lastActiveAt: latest(lastLoginAt, agg.lastUse.get(u.id)?._max.createdAt),
    activeDays14: agg.activeDays.get(u.id) ?? 0,
    paidTotal: agg.paid.get(u.id)?._sum.amount ?? 0,
    business: agg.business.has(u.id),
    encrypted: agg.encrypted.has(u.id),
    emailPending: u.emailPending,
    id: u.id,
    email: u.email,
    name: u.name,
    suspended: u.suspended,
    locked: !!u.lockedUntil && u.lockedUntil.getTime() > Date.now(),
    createdAt: u.createdAt.toISOString(),
    lastLoginAt: iso(u.lastLoginAt ?? s?._max.createdAt ?? null),
    activeSessions: s?._count._all ?? 0,
    categoryCount: agg.categories.get(u.id)?._count._all ?? 0,
    expenseCount: e?._count._all ?? 0,
    totalSpent: agg.encrypted.has(u.id) ? 0 : sumMoney([e?._sum.amount ?? 0]),
    currency: agg.settings.get(u.id)?.currency ?? "INR",
    lastExpenseAt: iso(e?._max.expenseDate ?? null),
  };
}

const USER_SELECT = {
  id: true,
  email: true,
  name: true,
  suspended: true,
  lockedUntil: true,
  createdAt: true,
  lastLoginAt: true,
  paidUntil: true,
  trialEndedAt: true,
  expensesAdded: true,
  emailPending: true,
} as const;

/**
 * Users with usage stats, filtered, sorted and paginated. Filtering happens
 * in memory after one pass of grouped queries, which is fine for the user
 * counts a personal-finance site has (thousands, not millions).
 */
export async function listUsers(query: unknown): Promise<AdminUserList> {
  const { totals, list, page, pageSize } = await filterUsers(query);
  const total = list.length;
  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  const p = Math.min(page, lastPage);
  return { totals, users: list.slice((p - 1) * pageSize, p * pageSize), total, page: p, pageSize };
}

/** Every user matching the query (same groups as the admin cards), sorted, not paginated. */
export async function filterUsers(query: unknown) {
  const { q, filter, sort, page, pageSize } = adminListQuerySchema.parse(query);
  // Temporary demo accounts are not real users.
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const [users, agg, earned, earnedMonth] = await Promise.all([
    prisma.user.findMany({ where: { isDemo: false }, select: USER_SELECT }),
    aggregates(),
    // Payments of deleted accounts still count (they stay, unlinked); only temporary demo accounts are left out.
    prisma.payment.aggregate({ where: { status: "paid", provider: "razorpay", OR: [{ userId: null }, { user: { isDemo: false } }] }, _sum: { amount: true }, _count: { _all: true } }),
    prisma.payment.aggregate({
      where: {
        status: "paid",
        provider: "razorpay",
        AND: [{ OR: [{ userId: null }, { user: { isDemo: false } }] }, { OR: [{ paidAt: { gte: monthStart } }, { paidAt: null, createdAt: { gte: monthStart } }] }],
      },
      _sum: { amount: true },
    }),
  ]);
  const rows = users.map((u) => toRow(u, agg));

  const since30 = Date.now() - 30 * DAY;
  const since7 = Date.now() - 7 * DAY;
  const active = (r: AdminUserRow) => !!r.lastLoginAt && Date.parse(r.lastLoginAt) >= since30;
  /** Signed up (and maybe signed in) but never added anything. */
  // (Categories alone don't count: every new account starts with a few.)
  const sleeping = (r: AdminUserRow) => r.expenseCount === 0 && !agg.lastUse.has(r.id);
  /** Used the app before, but nothing in the last 30 days. */
  const dormant = (r: AdminUserRow) => !sleeping(r) && (!r.lastActiveAt || Date.parse(r.lastActiveAt) < since30);
  const frequent = (r: AdminUserRow) => r.activeDays14 >= FREQUENT_DAYS;
  const isNew = (r: AdminUserRow) => Date.parse(r.createdAt) >= since7;
  const onBusiness = (r: AdminUserRow) => r.planState === "subscribed" && r.business;
  const onGeneral = (r: AdminUserRow) => r.planState === "subscribed" && !r.business;
  const totals = {
    users: rows.length,
    suspended: rows.filter((r) => r.suspended).length,
    locked: rows.filter((r) => r.locked).length,
    activeLast30: rows.filter(active).length,
    newLast30: rows.filter((r) => Date.parse(r.createdAt) >= since30).length,
    newLast7: rows.filter(isNew).length,
    expenses: rows.reduce((n, r) => n + r.expenseCount, 0),
    subscribed: rows.filter((r) => r.planState === "subscribed").length,
    general: rows.filter(onGeneral).length,
    business: rows.filter(onBusiness).length,
    limit: rows.filter((r) => r.planState === "limit").length,
    expired: rows.filter((r) => r.planState === "expired").length,
    free: rows.filter((r) => r.planState === "free").length,
    frequent: rows.filter(frequent).length,
    sleeping: rows.filter(sleeping).length,
    dormant: rows.filter(dormant).length,
    earnings: {
      total: earned._sum.amount ?? 0,
      thisMonth: earnedMonth._sum.amount ?? 0,
      payments: earned._count._all,
      payingUsers: rows.filter((r) => r.paidTotal > 0).length,
      currency: "INR",
    },
  };

  const needle = q.toLowerCase();
  let list = rows.filter((r) => !needle || r.name.toLowerCase().includes(needle) || r.email.includes(needle));
  list = list.filter((r) => {
    switch (filter) {
      case "suspended":
        return r.suspended;
      case "locked":
        return r.locked;
      case "active":
        return active(r);
      case "inactive":
        return !active(r);
      case "subscribed":
      case "limit":
      case "expired":
      case "free":
        return r.planState === filter;
      case "general":
        return onGeneral(r);
      case "business":
        return onBusiness(r);
      case "frequent":
        return frequent(r);
      case "sleeping":
        return sleeping(r);
      case "dormant":
        return dormant(r);
      case "new":
        return isNew(r);
      default:
        return true;
    }
  });
  const time = (s: string | null) => (s ? Date.parse(s) : 0);
  list.sort((a, b) => {
    // Frequent users: most active first, unless another order was chosen.
    if (filter === "frequent" && sort === "newest" && b.activeDays14 !== a.activeDays14) return b.activeDays14 - a.activeDays14;
    switch (sort) {
      case "oldest":
        return time(a.createdAt) - time(b.createdAt);
      case "name":
        return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
      case "lastLogin":
        return time(b.lastLoginAt) - time(a.lastLoginAt);
      case "expenses":
        return b.expenseCount - a.expenseCount;
      default:
        return time(b.createdAt) - time(a.createdAt);
    }
  });

  return { totals, list, page, pageSize };
}

export async function getUser(id: string): Promise<AdminUserDetail> {
  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      ...USER_SELECT,
      updatedAt: true,
      failedLogins: true,
      passwordHash: true,
      lastLoginIp: true,
      lastLoginCountry: true,
      lastLoginRegion: true,
      lastLoginCity: true,
      oauthAccounts: { select: { provider: true, email: true, createdAt: true } },
      vault: { select: { createdAt: true, migratedAt: true } },
    },
  });
  if (!user) throw notFound("User");
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const [agg, categories, perCategory, first, month, setting, sessions, recent, cashCount, loanCount] = await Promise.all([
    aggregates([id]),
    prisma.category.findMany({
      where: { userId: id },
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true, type: true, color: true, icon: true },
    }),
    prisma.expense.groupBy({ by: ["categoryId"], where: { userId: id }, _count: { _all: true }, _sum: { amount: true } }),
    prisma.expense.findFirst({ where: { userId: id }, orderBy: { expenseDate: "asc" }, select: { expenseDate: true } }),
    prisma.expense.aggregate({ where: { userId: id, expenseDate: { gte: monthStart } }, _sum: { amount: true } }),
    prisma.setting.findUnique({ where: { userId: id }, select: { dateFormat: true } }),
    prisma.session.findMany({
      where: { userId: id, expiresAt: { gt: now } },
      orderBy: { createdAt: "desc" },
      select: { id: true, createdAt: true, expiresAt: true, userAgent: true, viaAdmin: true, method: true, ip: true, country: true, region: true, city: true },
    }),
    prisma.expense.findMany({
      where: { userId: id },
      orderBy: [{ expenseDate: "desc" }, { createdAt: "desc" }],
      take: 10,
      select: { id: true, particular: true, amount: true, expenseDate: true, category: { select: { name: true } } },
    }),
    // Counts only: readable for encrypted accounts too.
    prisma.cashEntry.count({ where: { userId: id } }),
    prisma.loanEntry.count({ where: { userId: id } }),
  ]);
  const byCategory = new Map(perCategory.map((p) => [p.categoryId, p]));
  // Encrypted (Totalio Business): only counts, codes and dates are readable; names and amounts never leave the owner's browser.
  const sealed = agg.encrypted.has(id);
  const [plan, payments] = await Promise.all([getBilling({ id, isDemo: false, viaAdmin: false }), listPayments(id)]);
  return {
    plan,
    payments,
    ...toRow(user, agg),
    updatedAt: user.updatedAt.toISOString(),
    failedLogins: user.failedLogins,
    lockedUntil: iso(user.lockedUntil),
    normalCategories: categories.filter((c) => c.type === "NORMAL").length,
    calculatedCategories: categories.filter((c) => c.type === "CALCULATED").length,
    firstExpenseAt: iso(first?.expenseDate),
    spentThisMonth: sealed ? 0 : sumMoney([month._sum.amount ?? 0]),
    dateFormat: setting?.dateFormat ?? "dd MMM yyyy",
    sessions: sessions.map<AdminSession>((s) => ({
      id: s.id,
      createdAt: s.createdAt.toISOString(),
      expiresAt: s.expiresAt.toISOString(),
      userAgent: s.userAgent,
      viaAdmin: s.viaAdmin,
      method: s.method,
      ip: s.ip,
      place: { country: s.country, region: s.region, city: s.city },
    })),
    categories: categories.map<AdminCategory>((c) => ({
      ...c,
      type: c.type as AdminCategory["type"],
      expenseCount: byCategory.get(c.id)?._count._all ?? 0,
      name: sealed ? "" : c.name,
      total: sealed ? 0 : sumMoney([byCategory.get(c.id)?._sum.amount ?? 0]),
    })),
    signIn: {
      password: !!user.passwordHash,
      providers: user.oauthAccounts.map((p) => ({ provider: p.provider, email: p.email, linkedAt: p.createdAt.toISOString() })),
    },
    lastLogin: { ip: user.lastLoginIp, place: { country: user.lastLoginCountry, region: user.lastLoginRegion, city: user.lastLoginCity } },
    cashCount,
    loanCount,
    expensesAdded: user.expensesAdded,
    trialEndedAt: iso(user.trialEndedAt),
    encryption: user.vault ? { since: user.vault.createdAt.toISOString(), done: !!user.vault.migratedAt } : null,
    recentExpenses: (sealed ? [] : recent).map((e) => ({
      id: e.id,
      particular: e.particular,
      amount: e.amount,
      expenseDate: utcToDateKey(e.expenseDate),
      categoryName: e.category.name,
    })),
  };
}

async function assertUser(id: string) {
  const u = await prisma.user.findUnique({ where: { id }, select: { id: true, email: true, name: true } });
  if (!u) throw notFound("User");
  return u;
}

/** Name and email. */
export async function updateUser(id: string, input: unknown) {
  const data = adminUpdateUserSchema.parse(input);
  const u = await assertUser(id);
  if (data.email && data.email !== u.email) {
    const taken = await prisma.user.findUnique({ where: { email: data.email }, select: { id: true } });
    if (taken) throw conflict("Another account already uses this email.");
  }
  await prisma.user.update({
    where: { id },
    data: {
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.email !== undefined ? { email: data.email } : {}),
    },
  });
  const changes = [
    data.name !== undefined && data.name !== u.name && { field: "name", from: u.name, to: data.name },
    data.email !== undefined && data.email !== u.email && { field: "email", from: u.email, to: data.email },
  ].filter(Boolean) as { field: string; from: string; to: string }[];
  if (changes.length) {
    await audit({
      userId: id,
      actor: "admin",
      action: "admin.profile",
      summary: `Admin changed ${changes.map((c) => `${c.field} from ${quote(c.from)} to ${quote(c.to)}`).join(" and ")}`,
      details: { changes },
    });
  }
  return getUser(id);
}

/** A random password that satisfies the password rules (no look-alike characters). */
export function generatePassword(length = 12): string {
  const letters = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ";
  const digits = "23456789";
  const all = letters + digits;
  const chars = [letters[randomInt(letters.length)], digits[randomInt(digits.length)]];
  while (chars.length < length) chars.push(all[randomInt(all.length)]);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

/**
 * Sets a new password (given, or generated when `generate` is true), clears
 * any lockout and signs the user out everywhere. The new password is
 * returned once so the admin can pass it on; only its hash is stored.
 */
export async function setPassword(id: string, input: { newPassword?: unknown; generate?: boolean }) {
  await assertUser(id);
  const newPassword = input.generate ? generatePassword() : adminSetPasswordSchema.parse(input).newPassword;
  await prisma.user.update({
    where: { id },
    data: { passwordHash: await hashPassword(newPassword), failedLogins: 0, lockedUntil: null },
  });
  await prisma.session.deleteMany({ where: { userId: id } });
  forgetSessionLookups();
  await audit({
    userId: id,
    actor: "admin",
    action: "admin.password",
    summary: `Admin set a new ${input.generate ? "generated " : ""}password; signed out everywhere`,
  });
  return { user: await getUser(id), password: newPassword };
}

export async function unlockUser(id: string) {
  await assertUser(id);
  await prisma.user.update({ where: { id }, data: { failedLogins: 0, lockedUntil: null } });
  await audit({ userId: id, actor: "admin", action: "admin.unlock", summary: "Admin unlocked sign-in" });
  return getUser(id);
}

export async function signOutUser(id: string) {
  await assertUser(id);
  await prisma.session.deleteMany({ where: { userId: id } });
  forgetSessionLookups();
  await audit({ userId: id, actor: "admin", action: "admin.signout", summary: "Admin signed the user out everywhere" });
  return getUser(id);
}

export async function endUserSession(id: string, sessionId: string) {
  await assertUser(id);
  const { count } = await prisma.session.deleteMany({ where: { id: sessionId, userId: id } });
  forgetSessionLookups();
  if (!count) throw notFound("Session");
  await audit({ userId: id, actor: "admin", action: "admin.signout", summary: "Admin signed out one device" });
  return getUser(id);
}

export async function setSuspended(id: string, suspended: boolean) {
  await assertUser(id);
  await prisma.user.update({ where: { id }, data: { suspended } });
  if (suspended) {
    await prisma.session.deleteMany({ where: { userId: id } });
    forgetSessionLookups();
  }
  await audit({ userId: id, actor: "admin", action: suspended ? "admin.suspend" : "admin.reactivate", summary: suspended ? "Admin suspended the account" : "Admin reactivated the account" });
  return getUser(id);
}

/**
 * "Open their account": signs this browser in as the user (a short,
 * marked session), so the admin can see and change anything in the app.
 */
export async function impersonate(id: string) {
  const u = await prisma.user.findUnique({ where: { id }, select: { suspended: true } });
  if (!u) throw notFound("User");
  if (u.suspended) throw new HttpError(409, "Reactivate this account before opening it.");
  await startSession(id, { viaAdmin: true });
  await audit({ userId: id, actor: "admin", action: "admin.open", summary: "Admin opened the account (2-hour view)" });
}

export async function userBackup(id: string) {
  const u = await assertUser(id);
  const backup = await createBackup(prisma, id);
  await audit({ userId: id, actor: "admin", action: "admin.download", summary: "Admin downloaded the account's data" });
  return { email: u.email, backup };
}

/** Deletes the user and all their data. The caller must retype the email. */
export async function deleteUser(id: string, input: unknown) {
  const { confirmEmail } = adminDeleteUserSchema.parse(input);
  const u = await assertUser(id);
  if (confirmEmail !== u.email) throw new HttpError(400, "The email you typed doesn't match this account.");
  await purgeUser(id, { deletedBy: "admin" });
}

/**
 * Just the "Total users" card: all accounts and those new in the last 30 days, demo accounts
 * left out exactly as in filterUsers. Two count queries, for the admin's refresh button.
 */
export async function countUsers(): Promise<{ users: number; newLast30: number }> {
  const since30 = new Date(Date.now() - 30 * DAY);
  const [users, newLast30] = await Promise.all([
    prisma.user.count({ where: { isDemo: false } }),
    prisma.user.count({ where: { isDemo: false, createdAt: { gte: since30 } } }),
  ]);
  return { users, newLast30 };
}
