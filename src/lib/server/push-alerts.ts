import "server-only";
import { prisma } from "./db";
import { sendPush } from "./push";
import { expensePoints } from "./expenses";
import { listBudgets } from "./budgets";
import { getSettings } from "./settings";
import { getBilling, billingEnabled } from "./billing";
import { isEncrypted } from "./vault-mode";
import { analyzeAll, type BudgetAnalysis } from "@/lib/budget";
import { endingMessage } from "@/lib/billing";
import { formatDateKey, retentionCutoffKey, toDateKey } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import type { Category, Expense } from "@/lib/types";

/*
 * What the server tells the mobile app about, as push notifications.
 * Every function here is meant to run inside next/server's after(), so it
 * never slows down or breaks the request that triggered it.
 */

/** A budget's state for alerting: 0 = fine, 1 = passed its alert level, 2 = over the limit. */
const level = (a: BudgetAnalysis) => (a.limit > 0 && a.spent > a.limit ? 2 : a.limit > 0 && a.usedPct >= a.budget.alertAt ? 1 : 0);

/**
 * After expenses are added: when they push a budget past its alert level or
 * over its limit this month, tell the person's phones. The analysis is the
 * one the Budgets page uses (src/lib/budget.ts), run on the spending before
 * and after the new entries, so each threshold is announced once, when crossed.
 * End-to-end encrypted accounts are skipped (the server can't read amounts).
 */
export async function budgetAlertsAfter(userId: string, created: Expense[]) {
  if (!created.length) return;
  if (!(await prisma.pushDevice.count({ where: { userId } }))) return;
  if (await isEncrypted(userId)) return;
  // "Today" is the newest entry's day, when it's current (not a back-dated entry).
  const newest = created.reduce((m, e) => (e.expenseDate > m ? e.expenseDate : m), "");
  const yesterday = toDateKey(new Date(Date.now() - 86_400_000 * 1.5));
  if (newest < yesterday) return;
  const today = newest;
  const month = today.slice(0, 7);

  const budgets = await listBudgets(userId);
  if (!budgets.length) return;
  const [cats, settings, after] = await Promise.all([
    prisma.category.findMany({ where: { userId }, select: { id: true, code: true, name: true, color: true, icon: true, type: true } }),
    getSettings(userId),
    expensePoints(userId, retentionCutoffKey(), today),
  ]);
  const ids = new Set(created.map((e) => e.id));
  const before = after.filter((p) => !ids.has(p.id));
  const money = (n: number) => formatMoney(n, settings.currency);
  const opts = { month, today, earliest: retentionCutoffKey(), money, date: (k: string) => formatDateKey(k, settings.dateFormat) };
  const categories = cats as unknown as Category[];
  const was = analyzeAll(budgets, categories, before, opts);
  const now = analyzeAll(budgets, categories, after, opts);
  const prev = new Map([...was.items, ...(was.overall ? [was.overall] : [])].map((a) => [a.budget.id, level(a)]));

  const touched = new Set(created.map((e) => e.categoryId));
  for (const a of [...now.items, ...(now.overall ? [now.overall] : [])]) {
    if (a.budget.categoryId && !touched.has(a.budget.categoryId)) continue;
    const l = level(a);
    if (l <= (prev.get(a.budget.id) ?? 0)) continue;
    const name = a.category ? `${a.category.name} budget` : "Overall budget";
    await sendPush(userId, {
      kind: "budget",
      title: l === 2 ? `${name} exceeded` : `${name}: ${Math.round(a.usedPct)}% used`,
      body:
        l === 2
          ? `You've spent ${money(a.spent)} of ${money(a.limit)} this month (${money(a.spent - a.limit)} over).`
          : `${money(a.spent)} of ${money(a.limit)} spent. ${money(Math.max(0, a.remaining))} left for ${a.daysLeft} day${a.daysLeft === 1 ? "" : "s"}.`,
      data: { url: "/budgets" },
    });
  }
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
  const users = await prisma.user.findMany({
    where: { isDemo: false, suspended: false, pushDevices: { some: {} } },
    select: { id: true },
    take: 5000,
  });
  let sent = 0;
  for (const u of users) {
    const s = await getBilling({ id: u.id, isDemo: false, viaAdmin: false }, { tier: false });
    const text = endingMessage(s);
    if (!text) continue;
    sent += await sendPush(u.id, { kind: "plan", title: s.state === "paid" ? "Your plan ends soon" : "Your free plan ends soon", body: text, data: { url: "/settings" } });
  }
  return { checked: users.length, sent };
}
