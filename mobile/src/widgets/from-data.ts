import { activeCashWindow, cashPosition } from "@/lib/cash";
import { analyzeAll, monthOf, type BudgetOverview } from "@/lib/budget";
import { formatDateKey, retentionCutoffKey, todayKey } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { savingsSummary } from "@/lib/savings";
import type { Budget, CashEntry, Category, ExpensePoint, Saving, Settings } from "@/lib/types";
import { queryClient } from "~/lib/query-client";
import { balanceCard, budgetCard, budgetFigures, savingsCard } from "./cards";
import { getWidgetPrefs, showOnWidget } from "./index";

/*
 * The widget cards from data alone (no screens, no hooks), so the background refresh can update the
 * widgets while the app is closed. The open app does the same through WidgetSync (use-widget-sync.ts).
 */

type Money = (n: number) => string;

/** The budget card, plus on iOS the "a day" figure for each coming midnight of this month (no spending added). */
export function sendBudgetWidget(overview: BudgetOverview | null, money: Money, hideAmounts: boolean) {
  const figures = budgetFigures(overview);
  const timeline: { date: Date; card: ReturnType<typeof budgetCard> }[] = [];
  if (figures && !hideAmounts) {
    for (let d = 1; d < figures.daysLeft && d <= 31; d++) {
      const at = new Date();
      at.setHours(0, 0, 0, 0);
      at.setDate(at.getDate() + d);
      timeline.push({ date: at, card: budgetCard(figures, money, false, d) });
    }
  }
  showOnWidget("budget", budgetCard(figures, money, hideAmounts), timeline);
}

/** The spending a range needs: its own cached list, or the year's list when that covers it. */
function pointsFor(range: { from: string; to: string }, year: { from: string; to: string }): ExpensePoint[] | undefined {
  const own = queryClient.getQueryData<ExpensePoint[]>(["points", range.from, range.to]);
  if (own) return own;
  const all = queryClient.getQueryData<ExpensePoint[]>(["points", year.from, year.to]);
  if (!all || range.from < year.from || range.to > year.to) return undefined;
  return all.filter((p) => p.expenseDate >= range.from && p.expenseDate <= range.to);
}

/** The ranges the widgets read: the current money period, and the 13 months budgets look back over. */
export function widgetRanges(cash: CashEntry[] | undefined, today = todayKey()) {
  const year = { from: retentionCutoffKey(), to: today };
  const w = cash ? activeCashWindow(cash, today) : null;
  return { year, window: w ? { from: w.from, to: w.to } : null };
}

/**
 * Update every widget from the data saved on the phone (no requests). Skips a widget whose data
 * isn't there; the widgets themselves skip a card that hasn't changed.
 */
export function updateWidgetsFromCache() {
  const today = todayKey();
  const settings = queryClient.getQueryData<Settings>(["settings"]);
  const money: Money = (n) => formatMoney(n, settings?.currency ?? "INR");
  const date = (key: string) => formatDateKey(key, settings?.dateFormat ?? "dd MMM yyyy");
  const { hideAmounts } = getWidgetPrefs();
  const cash = queryClient.getQueryData<CashEntry[]>(["cash"]);
  const { year, window } = widgetRanges(cash, today);

  if (cash) {
    const points = window ? pointsFor(window, year) : [];
    if (points) showOnWidget("balance", balanceCard(cashPosition(cash, points, today), money, hideAmounts));
  }

  const savings = queryClient.getQueryData<Saving[]>(["savings"]);
  if (savings && cash) showOnWidget("savings", savingsCard(savingsSummary(savings, cash, today), savings.length, money, hideAmounts));

  const budgets = queryClient.getQueryData<Budget[]>(["budgets"]);
  const categories = queryClient.getQueryData<Category[]>(["categories"]);
  const yearPoints = queryClient.getQueryData<ExpensePoint[]>(["points", year.from, year.to]);
  if (budgets && categories && yearPoints) {
    const overview = analyzeAll(budgets, categories, yearPoints, { month: monthOf(today), today, earliest: year.from, money, date });
    sendBudgetWidget(overview, money, hideAmounts);
  }
}
