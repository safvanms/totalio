import "server-only";
import { z } from "zod";
import { prisma } from "./db";
import { utcToDateKey } from "@/lib/dates";
import type { AdminDeletedList, AdminRecentEntryRow, AdminSignInList, AdminSignInMethod, AdminSignInRow } from "@/lib/admin-types";

/*
 * Activity sections on the admin Users page:
 *  - latest sign-ins (one row per user, newest first, paged)
 *  - the 20 people who added an entry most recently, with that entry
 *
 * Built from the user row (last sign-in time and place), sessions and the audit
 * log. Demo accounts are left out. Entries of end-to-end encrypted accounts are
 * never shown, only that one was added.
 */

/** Audit actions that start a session for the user themselves. */
const SIGN_IN_ACTIONS = ["auth.login", "auth.signup", "auth.reset_done"];
/** Areas that count as using the app (same as the user list). */
const USE_AREAS = ["expense", "cash", "category", "settings", "data"];
const DAY = 86_400_000;

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const latest = (...ds: (Date | null | undefined)[]) => {
  const t = ds.reduce((m, d) => Math.max(m, d ? d.getTime() : 0), 0);
  return t ? new Date(t).toISOString() : null;
};

/** Sessions record the method; older sign-ins only have the log line ("Signed in with Google"). */
function toMethod(sessionMethod: string | null | undefined, summary: string | null | undefined): AdminSignInMethod | null {
  if (sessionMethod === "google" || sessionMethod === "apple") return sessionMethod;
  if (sessionMethod === "password" || sessionMethod === "signup" || sessionMethod === "reset") return "password";
  if (!summary) return null;
  if (/google/i.test(summary)) return "google";
  if (/apple/i.test(summary)) return "apple";
  return "password";
}

export async function recentSignIns(params: { page?: unknown; pageSize?: unknown }): Promise<AdminSignInList> {
  const pageSize = Math.min(100, Math.max(5, Math.floor(Number(params.pageSize)) || 10));
  const page = Math.max(1, Math.floor(Number(params.page)) || 1);
  const where = { isDemo: false, lastLoginAt: { not: null } };

  const [total, users] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      orderBy: { lastLoginAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: { id: true, name: true, email: true, lastLoginAt: true, lastLoginIp: true, lastLoginCountry: true, lastLoginRegion: true, lastLoginCity: true },
    }),
  ]);
  const ids = users.map((u) => u.id);
  if (!ids.length) return { rows: [], total, page, pageSize };

  const signInWhere = { userId: { in: ids }, actor: "user", action: { in: SIGN_IN_ACTIONS } };
  const now = new Date();
  const [counts, lastLogs, logouts, sessions] = await Promise.all([
    prisma.auditLog.groupBy({ by: ["userId"], where: signInWhere, _count: { _all: true } }),
    prisma.auditLog.groupBy({ by: ["userId"], where: signInWhere, _max: { createdAt: true } }),
    prisma.auditLog.groupBy({ by: ["userId"], where: { userId: { in: ids }, actor: "user", action: "auth.logout" }, _max: { createdAt: true } }),
    prisma.session.findMany({
      where: { userId: { in: ids }, viaAdmin: false },
      orderBy: { createdAt: "desc" },
      select: { userId: true, method: true, userAgent: true, createdAt: true, expiresAt: true },
    }),
  ]);

  // The log line of each user's latest sign-in (for the method and device of older sessions).
  const lastPairs = lastLogs.filter((l) => l._max.createdAt).map((l) => ({ userId: l.userId, createdAt: l._max.createdAt as Date }));
  const lines = lastPairs.length
    ? await prisma.auditLog.findMany({
        where: { ...signInWhere, OR: lastPairs },
        select: { userId: true, summary: true, userAgent: true },
      })
    : [];

  const countBy = new Map(counts.map((c) => [c.userId, c._count._all]));
  const logoutBy = new Map(logouts.map((l) => [l.userId, l._max.createdAt]));
  const lineBy = new Map(lines.map((l) => [l.userId, l]));
  const sessionBy = new Map<string, (typeof sessions)[number]>();
  const liveBy = new Map<string, number>();
  for (const s of sessions) {
    if (!sessionBy.has(s.userId)) sessionBy.set(s.userId, s); // newest first
    if (s.expiresAt > now) liveBy.set(s.userId, (liveBy.get(s.userId) ?? 0) + 1);
  }

  const rows: AdminSignInRow[] = users.map((u) => {
    const at = u.lastLoginAt as Date;
    // Only trust the newest session if it is this sign-in (same moment, give or take a few seconds).
    const s = sessionBy.get(u.id);
    const session = s && Math.abs(s.createdAt.getTime() - at.getTime()) < 60_000 ? s : null;
    const line = lineBy.get(u.id);
    return {
      id: u.id,
      name: u.name,
      email: u.email,
      lastSignInAt: at.toISOString(),
      signIns: Math.max(1, countBy.get(u.id) ?? 0),
      method: toMethod(session?.method, line?.summary),
      ip: u.lastLoginIp,
      place: { country: u.lastLoginCountry, region: u.lastLoginRegion, city: u.lastLoginCity },
      userAgent: session?.userAgent ?? line?.userAgent ?? null,
      lastLogoutAt: iso(logoutBy.get(u.id)),
      signedIn: liveBy.has(u.id),
      liveSessions: liveBy.get(u.id) ?? 0,
    };
  });
  return { rows, total, page, pageSize };
}

export async function recentEntries(limit = 20): Promise<AdminRecentEntryRow[]> {
  // Each user's newest entry, then the newest of those.
  const groups = await prisma.expense.groupBy({
    by: ["userId"],
    where: { userId: { not: null }, user: { isDemo: false } },
    _max: { createdAt: true },
    orderBy: { _max: { createdAt: "desc" } },
    take: limit,
  });
  const pairs = groups.filter((g) => g.userId && g._max.createdAt).map((g) => ({ userId: g.userId as string, createdAt: g._max.createdAt as Date }));
  if (!pairs.length) return [];
  const ids = pairs.map((p) => p.userId);
  const weekAgo = new Date(Date.now() - 7 * DAY);

  const [expenses, users, settings, vaults, week, lastUse] = await Promise.all([
    prisma.expense.findMany({
      where: { OR: pairs },
      orderBy: { createdAt: "desc" },
      select: { id: true, userId: true, particular: true, amount: true, expenseDate: true, createdAt: true, enc: true, category: { select: { name: true, enc: true } } },
    }),
    prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, email: true, lastLoginAt: true } }),
    prisma.setting.findMany({ where: { userId: { in: ids } }, select: { userId: true, currency: true } }),
    prisma.vault.findMany({ where: { userId: { in: ids } }, select: { userId: true } }),
    prisma.expense.groupBy({ by: ["userId"], where: { userId: { in: ids }, createdAt: { gte: weekAgo } }, _count: { _all: true } }),
    prisma.auditLog.groupBy({ by: ["userId"], where: { userId: { in: ids }, actor: "user", area: { in: USE_AREAS } }, _max: { createdAt: true } }),
  ]);

  const userBy = new Map(users.map((u) => [u.id, u]));
  const currencyBy = new Map(settings.map((s) => [s.userId, s.currency]));
  const sealed = new Set(vaults.map((v) => v.userId));
  const weekBy = new Map(week.map((w) => [w.userId, w._count._all]));
  const useBy = new Map(lastUse.map((l) => [l.userId, l._max.createdAt]));
  const expenseBy = new Map<string, (typeof expenses)[number]>();
  for (const e of expenses) if (e.userId && !expenseBy.has(e.userId)) expenseBy.set(e.userId, e);

  const rows: AdminRecentEntryRow[] = [];
  for (const { userId } of pairs) {
    const u = userBy.get(userId);
    const e = expenseBy.get(userId);
    if (!u || !e) continue;
    const encrypted = sealed.has(userId) || !!e.enc;
    rows.push({
      userId,
      name: u.name,
      email: u.email,
      lastActiveAt: latest(u.lastLoginAt, useBy.get(userId), e.createdAt),
      weekCount: weekBy.get(userId) ?? 0,
      entry: {
        id: e.id,
        addedAt: e.createdAt.toISOString(),
        date: utcToDateKey(e.expenseDate),
        particular: encrypted ? null : e.particular,
        amount: encrypted ? null : e.amount,
        category: encrypted || e.category.enc ? null : e.category.name,
        currency: currencyBy.get(userId) ?? "INR",
        encrypted,
      },
    });
  }
  return rows;
}

/** Remove records from the deleted-accounts list (the accounts themselves are already gone). */
export async function removeDeletedAccounts(input: unknown): Promise<{ removed: number }> {
  const { ids } = z.object({ ids: z.array(z.string().min(1).max(64)).min(1).max(100) }).parse(input);
  const { count } = await prisma.deletedAccount.deleteMany({ where: { id: { in: ids } } });
  return { removed: count };
}

/** Accounts that were deleted, newest first (paged). */
export async function deletedAccounts(params: { page?: unknown; pageSize?: unknown }): Promise<AdminDeletedList> {
  const pageSize = Math.min(100, Math.max(5, Math.floor(Number(params.pageSize)) || 10));
  const page = Math.max(1, Math.floor(Number(params.page)) || 1);
  const [total, last30, rows] = await Promise.all([
    prisma.deletedAccount.count(),
    prisma.deletedAccount.count({ where: { deletedAt: { gte: new Date(Date.now() - 30 * DAY) } } }),
    prisma.deletedAccount.findMany({ orderBy: { deletedAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize }),
  ]);
  return {
    rows: rows.map((r) => ({
      id: r.id,
      name: r.name,
      email: r.email,
      deletedBy: r.deletedBy === "admin" ? "admin" : "user",
      deletedAt: r.deletedAt.toISOString(),
      signedUpAt: r.signedUpAt.toISOString(),
      lastLoginAt: iso(r.lastLoginAt),
      method: r.method === "password" || r.method === "google" || r.method === "apple" ? r.method : null,
      expensesAdded: r.expensesAdded,
      everPaid: r.everPaid,
      place: { country: r.country, region: null, city: r.city },
    })),
    total,
    last30,
    page,
    pageSize,
  };
}
