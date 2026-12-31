import type { BudgetOverview } from "@/lib/budget";
import type { CashPosition } from "@/lib/cash";
import type { SavingsSummary } from "@/lib/savings";

/*
 * What each home-screen widget shows, worked out in the app from the same numbers as the
 * dashboard (cash position, savings summary, budget overview) and handed to the widget as
 * ready-made text: a widget can't format money or read the app's data itself.
 */

export type WidgetTone = "good" | "warn" | "bad" | "neutral";

export interface WidgetCard {
  /** ok: numbers; empty: nothing set up yet; hidden: amounts hidden; signedOut: no account on this phone */
  state: "ok" | "empty" | "hidden" | "signedOut";
  title: string;
  /** The big figure ("₹12,340"), or a short message when there's no figure */
  amount: string;
  /** The line under it */
  detail: string;
  /** One more line, shown where there's room (medium widgets) */
  extra: string;
  /** 0 to 1 for a progress bar; -1 for none */
  progress: number;
  tone: WidgetTone;
  /** Opened when the widget is tapped */
  url: string;
}

export const WIDGET_URLS = { balance: "totalio:///cash", savings: "totalio:///cash", budget: "totalio:///budgets" } as const;
const HIDDEN = "••••";

type Money = (n: number) => string;
const clamp01 = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);

export function signedOutCard(title: string, url: string): WidgetCard {
  return { state: "signedOut", title, amount: "Sign in", detail: "Open Totalio to see it here", extra: "", progress: -1, tone: "neutral", url };
}

/** Amounts hidden (Settings → Widgets): the layout stays, the figures don't. */
function hide(card: WidgetCard): WidgetCard {
  if (card.state !== "ok") return card;
  return { ...card, state: "hidden", amount: HIDDEN, detail: "Amounts hidden", extra: "", progress: -1, tone: "neutral" };
}

/** "Total balance": cash in hand for the current money period (the dashboard's card). */
export function balanceCard(position: CashPosition, money: Money, hidden: boolean): WidgetCard {
  const base = { title: "Total balance", url: WIDGET_URLS.balance, extra: "" };
  if (position.state !== "active") {
    return {
      ...base,
      state: "empty",
      amount: position.state === "none" ? "Add money" : "No period",
      detail: position.state === "none" ? "Add your income to see your balance" : "Add money for this period",
      progress: -1,
      tone: "neutral",
    };
  }
  const left = 1 - position.spentShare;
  const tone: WidgetTone = position.overspent > 0 ? "bad" : left >= 0.5 ? "good" : "warn";
  const card: WidgetCard = {
    ...base,
    state: "ok",
    amount: position.overspent > 0 ? `-${money(position.overspent)}` : money(position.cashInHand),
    detail: position.overspent > 0 ? "Overspent this period" : `${Math.round(clamp01(left) * 100)}% left · ${position.daysLeft} ${position.daysLeft === 1 ? "day" : "days"} to go`,
    extra: `Spent ${money(position.spent)} of ${money(position.added)}`,
    progress: clamp01(left),
    tone,
  };
  return hidden ? hide(card) : card;
}

/** "Total savings": everything in Savings, and this month's goal when there is one. */
export function savingsCard(summary: SavingsSummary, count: number, money: Money, hidden: boolean): WidgetCard {
  const base = { title: "Total savings", url: WIDGET_URLS.savings };
  if (!count) {
    return { ...base, state: "empty", amount: "Start saving", detail: "Create a Savings in Totalio", extra: "", progress: -1, tone: "neutral" };
  }
  const goal = summary.monthGoal > 0;
  const card: WidgetCard = {
    ...base,
    state: "ok",
    amount: money(summary.total),
    detail: goal ? `${money(summary.monthSaved)} of ${money(summary.monthGoal)} this month` : `Across ${count} ${count === 1 ? "goal" : "goals"}`,
    extra: goal ? (summary.monthLeft > 0 ? `${money(summary.monthLeft)} still to put in` : "This month's goal reached") : "",
    progress: goal ? clamp01(summary.monthSaved / summary.monthGoal) : -1,
    tone: "good",
  };
  return hidden ? hide(card) : card;
}

/** The figures the Budget widget is built from: the overall budget, or the category budgets added up. */
export interface BudgetFigures {
  limit: number;
  spent: number;
  remaining: number;
  daysLeft: number;
}

export function budgetFigures(overview: BudgetOverview | null): BudgetFigures | null {
  if (!overview) return null;
  const o = overview.overall;
  if (o && o.isCurrent && o.status !== "upcoming") return { limit: o.limit, spent: o.spent, remaining: o.remaining, daysLeft: o.daysLeft };
  const running = overview.items.filter((a) => a.isCurrent && a.status !== "upcoming");
  if (!running.length) return null;
  const t = overview.totals;
  return { limit: t.limit, spent: t.spent, remaining: t.remaining, daysLeft: t.daysLeft };
}

/**
 * "Budget": what's left of this month's budget, spent of the limit, and (where there's room)
 * what that leaves per day. `daysGone` moves the same figures to a later day of the month
 * (for the iOS timeline: no spending added, one day fewer to spread it over).
 */
export function budgetCard(f: BudgetFigures | null, money: Money, hidden: boolean, daysGone = 0): WidgetCard {
  const base = { title: "Budget", url: WIDGET_URLS.budget };
  if (!f) {
    return { ...base, state: "empty", amount: "Set a budget", detail: "Plan this month's spending", extra: "", progress: -1, tone: "neutral" };
  }
  const daysLeft = Math.max(0, f.daysLeft - daysGone);
  const over = f.remaining < 0;
  const used = f.limit > 0 ? f.spent / f.limit : over ? 1 : 0;
  const perDay = daysLeft > 0 && !over ? f.remaining / daysLeft : 0;
  const card: WidgetCard = {
    ...base,
    state: "ok",
    amount: over ? `-${money(-f.remaining)}` : money(f.remaining),
    detail: over ? `Over budget · ${money(f.spent)} of ${money(f.limit)}` : `Left of ${money(f.limit)} this month`,
    extra: over || !daysLeft ? `Spent ${money(f.spent)}` : `About ${money(perDay)} a day · ${daysLeft} ${daysLeft === 1 ? "day" : "days"} left`,
    progress: clamp01(used),
    tone: over ? "bad" : used >= 0.8 ? "warn" : "good",
  };
  return hidden ? hide(card) : card;
}
