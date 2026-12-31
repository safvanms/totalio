import { analyzeAll, type BudgetAnalysis } from "@/lib/budget";
import { retentionCutoffKey, toDateKey } from "@/lib/dates";
import { fromMinor, toMinor } from "@/lib/money";
import { savingMilestone, savingMilestoneText } from "@/lib/savings";
import type { Budget, CashEntry, Category, ExpensePoint } from "@/lib/types";

/*
 * The budget and savings alerts, worked out from the data itself. The server
 * uses this for normal accounts; for end-to-end encrypted ones the server can't
 * read the data, so the phone or the website runs the same code after a change.
 */

export interface Alert {
  kind: "budget" | "savings";
  /** What happened, without names or amounts: what an encrypted account's other devices are told. */
  event: AlertEvent;
  title: string;
  body: string;
  url: string;
}

export const ALERT_EVENTS = ["budget_warning", "budget_over", "saving_milestone", "saving_out"] as const;
export type AlertEvent = (typeof ALERT_EVENTS)[number];

/** The same alert with nothing personal in it (names and amounts stay encrypted). */
export const GENERIC_ALERTS: Record<AlertEvent, Omit<Alert, "event">> = {
  budget_warning: { kind: "budget", title: "Budget alert", body: "One of your budgets passed its warning level. Open Totalio to see.", url: "/budgets" },
  budget_over: { kind: "budget", title: "Budget exceeded", body: "One of your budgets went over its limit this month. Open Totalio to see.", url: "/budgets" },
  saving_milestone: { kind: "savings", title: "Savings milestone", body: "One of your savings passed a milestone. Open Totalio to see.", url: "/budgets?section=savings" },
  saving_out: { kind: "savings", title: "Money taken from savings", body: "Money was taken out of one of your savings. Open Totalio to see.", url: "/budgets?section=savings" },
};

/** A budget's state for alerting: 0 = fine, 1 = passed its alert level, 2 = over the limit. */
const level = (a: BudgetAnalysis) => (a.limit > 0 && a.spent > a.limit ? 2 : a.limit > 0 && a.usedPct >= a.budget.alertAt ? 1 : 0);

/**
 * After expenses are added: the budgets they pushed past their alert level or
 * over their limit this month. Each line is announced once, when crossed.
 * Back-dated entries (before yesterday) don't alert: the month's news is old.
 */
export function budgetAlerts(input: {
  budgets: Budget[];
  categories: Category[];
  /** Every expense point from the retention cutoff to today, including the new ones */
  after: ExpensePoint[];
  createdIds: string[];
  createdDates: string[];
  money: (n: number) => string;
  date: (k: string) => string;
  now?: Date;
}): Alert[] {
  const { budgets, categories, after, money } = input;
  if (!budgets.length || !input.createdIds.length) return [];
  const newest = input.createdDates.reduce((m, d) => (d > m ? d : m), "");
  const now = input.now ?? new Date();
  if (newest < toDateKey(new Date(now.getTime() - 86_400_000 * 1.5))) return [];
  const today = newest > toDateKey(now) ? toDateKey(now) : newest;
  const ids = new Set(input.createdIds);
  const before = after.filter((p) => !ids.has(p.id));
  const opts = { month: today.slice(0, 7), today, earliest: retentionCutoffKey(now), money, date: input.date };
  const all = (o: ReturnType<typeof analyzeAll>) => [...o.items, ...(o.overall ? [o.overall] : [])];
  const prev = new Map(all(analyzeAll(budgets, categories, before, opts)).map((a) => [a.budget.id, level(a)]));

  const out: Alert[] = [];
  for (const a of all(analyzeAll(budgets, categories, after, opts))) {
    const l = level(a);
    if (l === 0 || l <= (prev.get(a.budget.id) ?? 0)) continue;
    const name = a.category ? `${a.category.name} budget` : "Overall budget";
    out.push({
      kind: "budget",
      event: l === 2 ? "budget_over" : "budget_warning",
      title: l === 2 ? `${name} exceeded` : `${name}: ${Math.round(a.usedPct)}% used`,
      body:
        l === 2
          ? `You've spent ${money(a.spent)} of ${money(a.limit)} this month (${money(a.spent - a.limit)} over).`
          : `${money(a.spent)} of ${money(a.limit)} spent. ${money(Math.max(0, a.remaining))} left for ${a.daysLeft} day${a.daysLeft === 1 ? "" : "s"}.`,
      url: "/budgets",
    });
  }
  return out;
}

/** Money in a Savings: rows put in are negative (they leave the cash balance). */
export const savedIn = (rows: Pick<CashEntry, "amount">[]) => fromMinor(rows.reduce((s, r) => s - toMinor(r.amount), 0));

/**
 * After money moves in or out of a Savings: a milestone (25 / 50 / 75 % or the
 * target) when money went in, or a note when money was taken out.
 */
export function savingAlert(input: { name: string; target: number | null; before: number; after: number; money: (n: number) => string }): Alert | null {
  const { name, target, before, after, money } = input;
  const url = "/budgets?section=savings";
  if (toMinor(after) < toMinor(before)) {
    return { kind: "savings", event: "saving_out", title: `Money taken from ${name}`, body: `${money(before - after)} taken out. ${money(Math.max(0, after))} left in ${name}.`, url };
  }
  const m = savingMilestone(before, after, target);
  if (!m || !target) return null;
  return { kind: "savings", event: "saving_milestone", ...savingMilestoneText(m, name, after, target, money), url };
}
