import "server-only";
import { prisma } from "./db";
import { sendPush, sendPushMany, type PushMessage } from "./push";
import { expensePoints } from "./expenses";
import { listBudgets } from "./budgets";
import { getSettings } from "./settings";
import { billingForMany, billingEnabled } from "./billing";
import { isEncrypted } from "./vault-mode";
import { monthEnd, monthLabel, monthOf, monthStart } from "@/lib/budget";
import { budgetAlerts, savedIn, savingAlert } from "@/lib/alerts";
import { endingMessage } from "@/lib/billing";
import { dateKeyToUTC, formatDateKey, retentionCutoffKey, toDateKey, utcToDateKey } from "@/lib/dates";
import { formatMoney, fromMinor, toMinor } from "@/lib/money";
import type { Category, Expense } from "@/lib/types";

/*
 * What the server tells the mobile app about, as push notifications.
 * Every function here is meant to run inside next/server's after(), so it
 * never slows down or breaks the request that triggered it.
 */

/**
 * After expenses are added: when they push a budget past its alert level or
 * over its limit this month, tell the person's phones (src/lib/alerts.ts, the
 * same analysis the Budgets page uses). End-to-end encrypted accounts are
 * skipped: the server can't read amounts, so their phone or the website works
 * the alert out and asks for a generic one (/api/push/self).
 */
export async function budgetAlertsAfter(userId: string, created: Expense[]) {
  if (!created.length) return;
  if (!(await prisma.pushDevice.count({ where: { userId } }))) return;
  if (await isEncrypted(userId)) return;
  const budgets = await listBudgets(userId);
  if (!budgets.length) return;
  const [cats, settings, after] = await Promise.all([
    prisma.category.findMany({ where: { userId }, select: { id: true, code: true, name: true, color: true, icon: true, type: true } }),
    getSettings(userId),
    expensePoints(userId, retentionCutoffKey(), toDateKey(new Date(Date.now() + 86_400_000))),
  ]);
  const alerts = budgetAlerts({
    budgets,
    categories: cats as unknown as Category[],
    after,
    createdIds: created.map((e) => e.id),
    createdDates: created.map((e) => e.expenseDate),
    money: (n) => formatMoney(n, settings.currency),
    date: (k) => formatDateKey(k, settings.dateFormat),
  });
  for (const a of alerts) await sendPush(userId, { kind: a.kind, title: a.title, body: a.body, data: { url: a.url } });
}

/** After a payment is applied: confirm it on the person's phones. */
export async function paymentPush(userId: string, paidUntil: Date | null) {
  await sendPush(userId, {
    kind: "plan",
    title: "Payment received",
    body: paidUntil ? `Thank you! Your Totalio plan is active until ${formatDateKey(toDateKey(paidUntil))}.` : "Thank you! Your payment went through.",
    data: { url: "/settings" },
  });
}

/**
 * Daily (Vercel Cron → /api/cron/reminders): plan-ending reminders for people
 * with the app, the same message the website shows in its banner.
 */
export async function planReminders(): Promise<{ checked: number; sent: number }> {
  if (!billingEnabled()) return { checked: 0, sent: 0 };
  // About 3 queries in all (people, their entry counts, their phones), not one or two per person.
  const users = await prisma.user.findMany({
    where: { isDemo: false, suspended: false, pushDevices: { some: {} } },
    select: { id: true, createdAt: true, paidUntil: true, trialEndedAt: true, expensesAdded: true },
    take: 5000,
  });
  const plans = await billingForMany(users);
  const messages: { userId: string; msg: PushMessage }[] = [];
  for (const u of users) {
    const s = plans.get(u.id);
    const text = s && endingMessage(s);
    if (!s || !text) continue;
    messages.push({ userId: u.id, msg: { kind: "plan", title: s.state === "paid" ? "Your plan ends soon" : "Your free plan ends soon", body: text, data: { url: "/settings" } } });
  }
  return { checked: users.length, sent: await sendPushMany(messages) };
}

/* ------------------------------------------------------------------ */
/* Savings milestones                                                   */
/* ------------------------------------------------------------------ */

/**
 * After money moves in or out of a Savings (src/lib/alerts.ts):
 *  - put in, passing 25 / 50 / 75 % of the target or reaching it: tell the
 *    person's other phones (the phone that did it shows its own celebration);
 *  - taken out: tell every phone, like a bank's debit alert.
 * Encrypted accounts are skipped (the server can't read amounts; the phone or
 * the website asks for a generic alert instead).
 */
export async function savingAlertAfter(userId: string, savingId: string, rowId: string, except?: string) {
  if (await isEncrypted(userId)) return;
  const [saving, rows] = await Promise.all([
    prisma.saving.findFirst({ where: { id: savingId, userId }, select: { name: true, target: true } }),
    prisma.cashEntry.findMany({ where: { userId, savingId }, select: { id: true, amount: true } }),
  ]);
  if (!saving) return;
  const { currency } = await getSettings(userId);
  const a = savingAlert({
    name: saving.name,
    target: saving.target,
    before: savedIn(rows.filter((r) => r.id !== rowId)),
    after: savedIn(rows),
    money: (n) => formatMoney(n, currency),
  });
  if (!a) return;
  await sendPush(userId, { kind: "savings", title: a.title, body: a.body, data: { url: a.url } }, a.event === "saving_milestone" ? { except } : {});
}

/* ------------------------------------------------------------------ */
/* Weekly and monthly summaries                                         */
/* ------------------------------------------------------------------ */

/** Today's date in India (the summaries go out on Indian time). */
export const indiaToday = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
const shiftKey = (key: string, days: number) => utcToDateKey(new Date(dateKeyToUTC(key).getTime() + days * 86_400_000));

/** People who have the app with notifications: not demo, not suspended. */
async function appUsers() {
  const users = await prisma.user.findMany({
    where: { isDemo: false, suspended: false, pushDevices: { some: {} } },
    select: { id: true, vault: { select: { id: true } }, setting: { select: { currency: true } } },
    take: 20_000,
  });
  return users.map((u) => ({ id: u.id, encrypted: !!u.vault, currency: u.setting?.currency ?? "INR" }));
}

/** Spending per person and category between two days (inclusive), for unencrypted accounts. */
async function spendBy(ids: string[], from: string, to: string) {
  const out = new Map<string, { total: number; count: number; cats: Map<string, number> }>();
  for (let i = 0; i < ids.length; i += 1000) {
    const groups = await prisma.expense.groupBy({
      by: ["userId", "categoryId"],
      where: { userId: { in: ids.slice(i, i + 1000) }, enc: null, expenseDate: { gte: dateKeyToUTC(from), lte: dateKeyToUTC(to) } },
      _sum: { amount: true },
      _count: { _all: true },
    });
    for (const g of groups) {
      if (!g.userId) continue;
      const cur = out.get(g.userId) ?? { total: 0, count: 0, cats: new Map<string, number>() };
      const minor = toMinor(g._sum.amount ?? 0);
      cur.total += minor;
      cur.count += g._count._all;
      cur.cats.set(g.categoryId, (cur.cats.get(g.categoryId) ?? 0) + minor);
      out.set(g.userId, cur);
    }
  }
  return out;
}

/** "12% less than last week" / "about the same as last month" / "" (no earlier spending to compare). */
function compare(now: number, before: number, period: string) {
  if (before <= 0) return "";
  const pct = Math.round(((now - before) / before) * 100);
  if (Math.abs(pct) < 3) return `about the same as last ${period}`;
  return pct < 0 ? `${-pct}% less than last ${period}` : `${pct}% more than last ${period}`;
}

async function topCategoryNames(catIds: string[]) {
  const rows = catIds.length ? await prisma.category.findMany({ where: { id: { in: [...new Set(catIds)] } }, select: { id: true, name: true } }) : [];
  return new Map(rows.map((r) => [r.id, r.name]));
}

type Summary = { kind: "week" | "month"; from: string; to: string; prevFrom: string; prevTo: string; label: string };

async function sendSummaries(p: Summary): Promise<{ checked: number; sent: number }> {
  const users = await appUsers();
  const plain = users.filter((u) => !u.encrypted).map((u) => u.id);
  const [now, prev] = await Promise.all([spendBy(plain, p.from, p.to), spendBy(plain, p.prevFrom, p.prevTo)]);
  const tops = new Map<string, string>();
  for (const [userId, s] of now) {
    const top = [...s.cats.entries()].sort((a, b) => b[1] - a[1])[0];
    if (top) tops.set(userId, top[0]);
  }
  const names = await topCategoryNames([...tops.values()]);
  const period = p.kind === "week" ? "week" : "month";
  const title = p.kind === "week" ? "Your week in Totalio" : `Your ${p.label} summary`;
  const messages: { userId: string; msg: PushMessage }[] = [];
  for (const u of users) {
    if (u.encrypted) {
      // The server can't read encrypted amounts: point to the report, which the phone decrypts.
      messages.push({ userId: u.id, msg: { kind: "summary", title, body: `See how your ${p.kind === "week" ? "week" : p.label} went: spending, top categories and more.`, data: { url: "/reports" } } });
      continue;
    }
    const s = now.get(u.id);
    const before = prev.get(u.id)?.total ?? 0;
    if (!s || s.total <= 0) {
      // Nothing this time and nothing before either: they aren't using it, so no nudge.
      if (before <= 0) continue;
      messages.push({ userId: u.id, msg: { kind: "summary", title, body: `No spending logged this ${period}. Anything to add?`, data: { url: "/expenses?add=1" } } });
      continue;
    }
    const money = (minor: number) => formatMoney(fromMinor(minor), u.currency);
    const cmp = compare(s.total, before, period);
    const topId = tops.get(u.id);
    const topName = topId ? names.get(topId) : undefined;
    const topAmt = topId ? s.cats.get(topId) ?? 0 : 0;
    const parts = [
      `You spent ${money(s.total)} ${p.kind === "week" ? "this week" : `in ${p.label}`}${cmp ? `, ${cmp}` : ""}.`,
      topName && s.cats.size > 1 ? `Most on ${topName} (${money(topAmt)}).` : "",
    ];
    messages.push({ userId: u.id, msg: { kind: "summary", title, body: parts.filter(Boolean).join(" "), data: { url: "/reports" } } });
  }
  return { checked: users.length, sent: await sendPushMany(messages) };
}

/** Sunday evening (Vercel Cron → /api/cron/weekly): this week, Monday to today, against the week before. */
export function weeklySummaries() {
  const today = indiaToday();
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  const from = shiftKey(today, -((dow + 6) % 7)); // this week's Monday
  return sendSummaries({ kind: "week", from, to: today, prevFrom: shiftKey(from, -7), prevTo: shiftKey(from, -1), label: "week" });
}

/** The 1st of each month (from the daily cron): last month against the month before. */
export function monthlySummaries() {
  const today = indiaToday();
  const last = monthOf(shiftKey(`${today.slice(0, 7)}-01`, -1));
  const before = monthOf(shiftKey(`${last}-01`, -1));
  return sendSummaries({ kind: "month", from: monthStart(last), to: monthEnd(last), prevFrom: monthStart(before), prevTo: monthEnd(before), label: monthLabel(last) });
}

/* ------------------------------------------------------------------ */
/* Announcements                                                        */
/* ------------------------------------------------------------------ */

/** Every app user (with notifications), or these people: an announcement from the admin. */
export async function announcementPush(msg: { title: string; body: string; url?: string }, userIds?: string[]) {
  const ids = userIds ?? (await appUsers()).map((u) => u.id);
  return sendPushMany(ids.map((userId) => ({ userId, msg: { kind: "news" as const, title: msg.title, body: msg.body, data: { url: msg.url || "/dashboard" } } })));
}
