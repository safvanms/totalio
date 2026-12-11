/*
 * Budget analysis. Pure and framework-free, so it runs the same in the browser
 * for plain and end-to-end encrypted accounts, and is unit-tested.
 *
 * For a budget and a month it works out:
 *  - the month's limit: pro-rated when the budget starts mid-month (set on the
 *    10th of a 30-day month → 21/30 of the amount), plus money carried over
 *    from earlier months when rollover is on;
 *  - spent, remaining, % used, a safe amount to spend per day for the days left;
 *  - the pace: how much "should" be spent by today, and a projection for the
 *    month end (blended with the usual monthly spend early in the month, when a
 *    few days of data say little);
 *  - history: up to 6 earlier months against the budget, over-budget streaks
 *    with the average overspend (% and amount), the trend, a suggested amount;
 *  - plain-language insights with what to do next.
 */
import type { Budget, Category, ExpensePoint } from "@/lib/types";
import { fromMinor, toMinor } from "@/lib/money";

/* Calendar helpers (pure "YYYY-MM-DD" / "YYYY-MM" strings, timezone-proof) */

export type MonthKey = string;

const utc = (key: string) => Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10));
const keyOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const DAY = 86_400_000;

export const monthOf = (dateKey: string): MonthKey => dateKey.slice(0, 7);
export const daysInMonth = (m: MonthKey) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).getUTCDate();
export const monthStart = (m: MonthKey) => `${m}-01`;
export const monthEnd = (m: MonthKey) => `${m}-${String(daysInMonth(m)).padStart(2, "0")}`;
export function addMonths(m: MonthKey, n: number): MonthKey {
  const d = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}
/** Whole days from a to b (b − a). */
export const dayDiff = (a: string, b: string) => Math.round((utc(b) - utc(a)) / DAY);
const addDays = (key: string, n: number) => keyOf(utc(key) + n * DAY);
const maxKey = (a: string, b: string) => (a > b ? a : b);
const minKey = (a: string, b: string) => (a < b ? a : b);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const monthLabel = (m: MonthKey, withYear = false) => `${MONTHS[+m.slice(5, 7) - 1]}${withYear ? ` ${m.slice(0, 4)}` : ""}`;

/** A friendly round amount at or above n (50s under 1k, 100s under 10k, 500s under 100k, then 1000s). */
export function niceRound(n: number): number {
  if (n <= 0) return 0;
  const step = n < 1_000 ? 50 : n < 10_000 ? 100 : n < 100_000 ? 500 : 1_000;
  return Math.ceil(n / step) * step;
}

const pct = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : part > 0 ? Infinity : 0);
const r2 = (n: number) => Math.round(n * 100) / 100;

/* Spending index ---------------------------------------------------------- */

export const ALL = "*";

/** Spending per day (minor units), per category and for everything (ALL). */
export interface SpendIndex {
  days: Map<string, Map<string, number>>;
  /** First day with any expense (the account's data starts here) */
  firstDay: string | null;
  points: ExpensePoint[];
}

export function indexSpending(points: ExpensePoint[]): SpendIndex {
  const days = new Map<string, Map<string, number>>();
  let firstDay: string | null = null;
  const add = (key: string, day: string, minor: number) => {
    let m = days.get(key);
    if (!m) days.set(key, (m = new Map()));
    m.set(day, (m.get(day) ?? 0) + minor);
  };
  for (const p of points) {
    const minor = toMinor(p.amount);
    add(p.categoryId, p.expenseDate, minor);
    add(ALL, p.expenseDate, minor);
    if (!firstDay || p.expenseDate < firstDay) firstDay = p.expenseDate;
  }
  return { days, firstDay, points };
}

/** Total spent from `from` to `to` (inclusive), major units. */
function spentBetween(idx: SpendIndex, key: string, from: string, to: string): number {
  const m = idx.days.get(key);
  if (!m || from > to) return 0;
  let t = 0;
  for (const [day, v] of m) if (day >= from && day <= to) t += v;
  return fromMinor(t);
}

/* Types ---------------------------------------------------------------- */

export type BudgetStatus = "over" | "risk" | "warning" | "ok" | "upcoming";
export type InsightTone = "critical" | "warning" | "good" | "info";

export interface Insight {
  id: string;
  tone: InsightTone;
  title: string;
  text: string;
  /** Optional one-tap fix: set the budget to this amount */
  action?: { kind: "raise" | "lower" | "create"; amount: number; categoryId?: string | null };
}

export interface MonthResult {
  month: MonthKey;
  label: string;
  /** Before the budget existed: compared with the current amount, for reference */
  beforeStart: boolean;
  /** Pro-rated part of the amount for this month */
  base: number;
  /** Carried over from earlier months (rollover) */
  carry: number;
  /** base + carry */
  limit: number;
  spent: number;
  over: boolean;
  /** Spending scaled to a whole month (for partial months), used for averages */
  rate: number;
  /** Days of the month that counted */
  activeDays: number;
}

export interface PacePoint {
  day: string;
  label: string;
  /** Cumulative spending (null for days still to come) */
  spent: number | null;
  /** Even spending to land exactly on the limit */
  pace: number;
  /** Projection from today to the month end (null before today) */
  projected: number | null;
}

export interface BudgetAnalysis {
  budget: Budget;
  /** null for the overall budget */
  category: Pick<Category, "id" | "name" | "color" | "icon" | "code" | "type"> | null;
  name: string;
  month: MonthKey;
  isCurrent: boolean;
  status: BudgetStatus;
  /** Period that counts this month (budget start or the 1st, to the month end) */
  from: string;
  to: string;
  totalDays: number;
  activeDays: number;
  prorated: boolean;
  /** activeDays / totalDays, % */
  proratePct: number;
  base: number;
  carry: number;
  limit: number;
  spent: number;
  remaining: number;
  usedPct: number;
  /** Days of the period gone, today included */
  elapsedDays: number;
  /** Days left, today included (0 for past months) */
  daysLeft: number;
  /** What even spending would have reached by today */
  expected: number;
  /** spent − expected: above 0 = ahead of pace */
  paceGap: number;
  dailyAvg: number;
  safeDaily: number;
  /** Current month: what today may take, i.e. what was left this morning spread over the days left (0 otherwise) */
  todayAllowance: number;
  /** Current month: spent today */
  spentToday: number;
  /** todayAllowance − spentToday; below 0 = over today's share */
  leftToday: number;
  /** Entries in the last 30 days: how often this budget is used */
  recentCount: number;
  projected: number;
  history: MonthResult[];
  overStreak: number;
  overMonths: number;
  /** Average overspend in the current streak (or over-budget months), % of the limit and amount */
  avgOverPct: number;
  avgOverAmount: number;
  /** Usual monthly spend (recent months, weighted), null without history */
  usual: number | null;
  /** % change per month (linear trend over the history), null with < 3 months */
  trendPct: number | null;
  suggested: number | null;
  topExpenses: ExpensePoint[];
  series: PacePoint[];
  insights: Insight[];
}

export interface AnalyzeOptions {
  month: MonthKey;
  today: string;
  /** Earliest day data is kept for (retention cutoff) */
  earliest: string;
  money: (n: number) => string;
  date: (key: string) => string;
  /** How many earlier months to look at */
  historyMonths?: number;
}

/* Core ----------------------------------------------------------------- */

interface Scope {
  key: string;
  amount: number;
  startDate: string;
  rollover: boolean;
}

/** Limit and spending for one month (null when the budget hasn't started by the month end). */
function monthFigures(idx: SpendIndex, s: Scope, m: MonthKey, carry: number, dataStart: string | null): MonthResult | null {
  const totalDays = daysInMonth(m);
  const mStart = monthStart(m);
  const mEnd = monthEnd(m);
  const beforeStart = s.startDate > mEnd;
  // Before the budget existed, months are compared from the first day with data (someone who joined on the 10th).
  const from = beforeStart ? maxKey(mStart, dataStart ?? mStart) : maxKey(mStart, s.startDate);
  if (from > mEnd) return null;
  const activeDays = dayDiff(from, mEnd) + 1;
  const base = r2((s.amount * activeDays) / totalDays);
  const spent = spentBetween(idx, s.key, from, mEnd);
  const limit = r2(base + (beforeStart ? 0 : carry));
  return {
    month: m,
    label: monthLabel(m),
    beforeStart,
    base,
    carry: beforeStart ? 0 : carry,
    limit,
    spent,
    over: toMinor(spent) > toMinor(limit),
    rate: r2((spent / activeDays) * totalDays),
    activeDays,
  };
}

/** Money carried into month m from the budget's start month (rollover on). Never negative. */
function carryInto(idx: SpendIndex, s: Scope, m: MonthKey): number {
  if (!s.rollover) return 0;
  let carry = 0;
  for (let k = monthOf(s.startDate); k < m; k = addMonths(k, 1)) {
    const f = monthFigures(idx, s, k, carry, null);
    if (!f) continue;
    carry = Math.max(0, r2(f.limit - f.spent));
  }
  return carry;
}

/** Earlier months (oldest first) with data, up to `count`, compared with the budget. */
function historyFor(idx: SpendIndex, s: Scope, m: MonthKey, earliest: string, count: number): MonthResult[] {
  const firstData = idx.firstDay;
  if (!firstData) return [];
  const floor = monthOf(maxKey(earliest, firstData));
  const out: MonthResult[] = [];
  for (let k = addMonths(m, -1); k >= floor && out.length < count; k = addMonths(k, -1)) {
    const f = monthFigures(idx, s, k, carryInto(idx, s, k), firstData);
    if (f) out.unshift(f);
  }
  return out;
}

/** Weighted recent monthly spend: the latest month counts most (3, 2, 1). */
function usualSpend(history: MonthResult[]): number | null {
  const recent = history.slice(-3).reverse();
  if (!recent.length) return null;
  const w = [3, 2, 1];
  let t = 0;
  let ws = 0;
  recent.forEach((h, i) => {
    t += h.rate * w[i];
    ws += w[i];
  });
  return r2(t / ws);
}

/** Least-squares slope over the monthly rates, as % of their mean per month. */
function trendOf(history: MonthResult[]): number | null {
  if (history.length < 3) return null;
  const ys = history.map((h) => h.rate);
  const n = ys.length;
  const mean = ys.reduce((a, b) => a + b, 0) / n;
  if (mean <= 0) return null;
  const xm = (n - 1) / 2;
  let num = 0;
  let den = 0;
  ys.forEach((y, x) => {
    num += (x - xm) * (y - mean);
    den += (x - xm) ** 2;
  });
  return Math.round(((num / den) / mean) * 1000) / 10;
}

export function analyzeBudget(
  budget: Budget,
  category: BudgetAnalysis["category"],
  idx: SpendIndex,
  o: AnalyzeOptions,
): BudgetAnalysis {
  const s: Scope = { key: budget.categoryId ?? ALL, amount: budget.amount, startDate: budget.startDate, rollover: budget.rollover };
  const name = category?.name ?? "All spending";
  const m = o.month;
  const isCurrent = m === monthOf(o.today);
  const totalDays = daysInMonth(m);
  const mEnd = monthEnd(m);
  const history = historyFor(idx, s, m, o.earliest, o.historyMonths ?? 6);
  const upcoming = budget.startDate > (isCurrent ? o.today : mEnd);

  const carry = carryInto(idx, s, m);
  const from = maxKey(monthStart(m), budget.startDate);
  const activeDays = from > mEnd ? 0 : dayDiff(from, mEnd) + 1;
  const base = activeDays ? r2((budget.amount * activeDays) / totalDays) : 0;
  const limit = r2(base + carry);
  const lastDay = isCurrent ? minKey(o.today, mEnd) : mEnd;
  const spent = activeDays ? spentBetween(idx, s.key, from, lastDay) : 0;
  const remaining = r2(limit - spent);
  const elapsedDays = upcoming || !activeDays ? 0 : dayDiff(from, lastDay) + 1;
  const daysLeft = isCurrent && !upcoming && activeDays ? dayDiff(o.today, mEnd) + 1 : 0;
  const expected = activeDays ? r2((limit * elapsedDays) / activeDays) : 0;
  const dailyAvg = elapsedDays ? r2(spent / elapsedDays) : 0;
  const usual = usualSpend(history);

  // Month-end projection: straight-line from the days so far, blended with the usual month while there are few days.
  let projected = spent;
  if (isCurrent && elapsedDays > 0 && daysLeft > 0) {
    const linear = (spent / elapsedDays) * activeDays;
    const w = Math.min(1, elapsedDays / 7);
    const typical = usual !== null ? (usual * activeDays) / totalDays : linear;
    projected = r2(Math.max(spent, w * linear + (1 - w) * typical));
  }
  const safeDaily = daysLeft ? r2(Math.max(0, remaining) / daysLeft) : 0;
  const usedPct = pct(spent, limit);

  // Today: what was left this morning, spread over the days left, minus what's already spent today.
  const spentToday = daysLeft && o.today >= from ? spentBetween(idx, s.key, o.today, o.today) : 0;
  const todayAllowance = daysLeft ? r2(Math.max(0, limit - (spent - spentToday)) / daysLeft) : 0;
  const leftToday = r2(todayAllowance - spentToday);
  // How often this budget gets used: entries in the last 30 days (up to today or the month end).
  const freqTo = isCurrent ? o.today : mEnd;
  const freqFrom = addDays(freqTo, -29);
  const recentCount = idx.points.filter((p) => (s.key === ALL || p.categoryId === s.key) && p.expenseDate >= freqFrom && p.expenseDate <= freqTo).length;

  let status: BudgetStatus = "ok";
  if (upcoming || !activeDays) status = "upcoming";
  else if (toMinor(spent) > toMinor(limit)) status = "over";
  // A few days say little on their own; with history the projection already leans on the usual month.
  else if (isCurrent && projected > limit * 1.03 && (elapsedDays >= 3 || usual !== null)) status = "risk";
  else if (usedPct >= budget.alertAt) status = "warning";

  // Over-budget streak: consecutive most recent earlier months over the limit.
  let overStreak = 0;
  for (let i = history.length - 1; i >= 0 && history[i].over; i--) overStreak++;
  const overMonths = history.filter((h) => h.over).length;
  const overSet = overStreak ? history.slice(-overStreak) : history.filter((h) => h.over);
  const overTotal = overSet.reduce((t, h) => t + (h.spent - h.limit), 0);
  const limitTotal = overSet.reduce((t, h) => t + h.limit, 0);
  const avgOverAmount = overSet.length ? r2(overTotal / overSet.length) : 0;
  const avgOverPct = limitTotal > 0 ? Math.round((overTotal / limitTotal) * 100) : 0;
  const trendPct = trendOf(history);
  const suggested = usual !== null && history.length >= 2 ? niceRound(usual * 1.05) : null;

  const scoped = idx.points.filter(
    (p) => (s.key === ALL || p.categoryId === s.key) && p.expenseDate >= from && p.expenseDate <= lastDay,
  );
  const topExpenses = [...scoped].sort((a, b) => b.amount - a.amount).slice(0, 3);

  // Daily cumulative spending against an even pace, and the projection to the month end.
  const series: PacePoint[] = [];
  if (activeDays) {
    const byDay = new Map<string, number>();
    for (const p of scoped) byDay.set(p.expenseDate, (byDay.get(p.expenseDate) ?? 0) + toMinor(p.amount));
    let cum = 0;
    const perDayAhead = daysLeft > 1 ? (projected - spent) / (daysLeft - 1) : 0;
    for (let i = 0; i < activeDays; i++) {
      const day = addDays(from, i);
      const future = isCurrent && day > o.today;
      if (!future) cum += byDay.get(day) ?? 0;
      const ahead = isCurrent && day >= o.today ? r2(spent + perDayAhead * dayDiff(o.today, day)) : null;
      series.push({
        day,
        label: String(+day.slice(8, 10)),
        spent: future ? null : fromMinor(cum),
        pace: r2((limit * (i + 1)) / activeDays),
        projected: daysLeft > 1 ? ahead : null,
      });
    }
  }

  const a: BudgetAnalysis = {
    budget,
    category,
    name,
    month: m,
    isCurrent,
    status,
    from,
    to: mEnd,
    totalDays,
    activeDays,
    prorated: activeDays > 0 && activeDays < totalDays,
    proratePct: Math.round((activeDays / totalDays) * 100),
    base,
    carry,
    limit,
    spent,
    remaining,
    usedPct,
    elapsedDays,
    daysLeft,
    expected,
    paceGap: r2(spent - expected),
    dailyAvg,
    safeDaily,
    todayAllowance,
    spentToday,
    leftToday,
    recentCount,
    projected,
    history,
    overStreak,
    overMonths,
    avgOverPct,
    avgOverAmount,
    usual,
    trendPct,
    suggested,
    topExpenses,
    series,
    insights: [],
  };
  a.insights = insightsFor(a, o);
  return a;
}

/* Insights --------------------------------------------------------------- */

const fmtPct = (n: number) => (Number.isFinite(n) ? `${Math.round(n)}%` : "—");
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function insightsFor(a: BudgetAnalysis, o: AnalyzeOptions): Insight[] {
  const { money } = o;
  const out: Insight[] = [];
  const on = a.category ? `on ${a.name}` : "overall";
  const yourBudget = a.category ? `your ${a.name} budget` : "your overall budget";
  const spendingOn = a.category ? `spending on ${a.name}` : "your spending";
  const raiseTo = a.suggested && a.suggested > a.budget.amount ? a.suggested : niceRound(a.budget.amount + a.avgOverAmount);

  if (a.status === "upcoming") {
    out.push({
      id: "upcoming",
      tone: "info",
      title: "Starts soon",
      text: `This budget starts on ${o.date(a.budget.startDate)}. Spending before then doesn't count against it.`,
    });
    return out;
  }

  // 1. Over budget again and again: the requested "spending X% / Y more on average" advice.
  if (a.overStreak >= 2) {
    out.push({
      id: "streak",
      tone: "critical",
      title: `Over budget ${a.overStreak} months in a row`,
      text:
        `You are spending ${a.avgOverPct}% more than ${yourBudget}: on average ${money(a.avgOverAmount)} more each month. ` +
        `If this spending is necessary, update the budget to about ${money(raiseTo)}; otherwise, take care of ${spendingOn}.`,
      action: { kind: "raise", amount: raiseTo },
    });
  } else if (a.overStreak === 1) {
    const last = a.history[a.history.length - 1];
    out.push({
      id: "last-month",
      tone: "warning",
      title: `Over budget in ${monthLabel(last.month, true)}`,
      text: `You spent ${money(last.spent - last.limit)} (${fmtPct(pct(last.spent - last.limit, last.limit))}) more than the budget that month. Keep an eye on it so it doesn't become a habit.`,
    });
  } else if (a.overMonths >= 2 && a.history.length >= 3) {
    out.push({
      id: "often-over",
      tone: "warning",
      title: `Over budget in ${a.overMonths} of the last ${a.history.length} months`,
      text: `When it goes over, it's by about ${a.avgOverPct}% (${money(a.avgOverAmount)}). If those months are normal for you, consider a budget of ${money(raiseTo)}.`,
      action: { kind: "raise", amount: raiseTo },
    });
  }

  // 2. This month.
  if (a.status === "over") {
    out.push({
      id: "over",
      tone: "critical",
      title: `Over budget by ${money(-a.remaining)}`,
      text: a.isCurrent
        ? `You've used ${fmtPct(a.usedPct)} of this month's budget with ${plural(a.daysLeft, "day")} still to go. Pause non-essential ${spendingOn} for the rest of the month.`
        : `You spent ${fmtPct(a.usedPct)} of the budget in ${monthLabel(a.month, true)}.`,
    });
  } else if (a.status === "risk") {
    const over = a.projected - a.limit;
    out.push({
      id: "risk",
      tone: "warning",
      title: "On pace to overspend",
      text:
        `At this pace you'll spend about ${money(a.projected)} by ${o.date(a.to)}, ${money(over)} (${fmtPct(pct(over, a.limit))}) over. ` +
        `Keep it under ${money(a.safeDaily)} a day for the remaining ${plural(a.daysLeft, "day")} to stay within budget.`,
    });
  } else if (a.status === "warning") {
    out.push({
      id: "alert",
      tone: "warning",
      title: `${fmtPct(a.usedPct)} used`,
      text: a.isCurrent
        ? `You've reached your ${a.budget.alertAt}% alert. ${money(Math.max(0, a.remaining))} is left for ${plural(a.daysLeft, "day")}: about ${money(a.safeDaily)} a day.`
        : `You stayed within budget, with ${money(a.remaining)} to spare.`,
    });
  } else if (a.isCurrent) {
    out.push({
      id: "on-track",
      tone: "good",
      title: "On track",
      text:
        a.paceGap < 0
          ? `You're ${money(-a.paceGap)} below the even pace. You can spend about ${money(a.safeDaily)} a day for the remaining ${plural(a.daysLeft, "day")}.`
          : `You can spend about ${money(a.safeDaily)} a day for the remaining ${plural(a.daysLeft, "day")}.`,
    });
  } else {
    out.push({ id: "within", tone: "good", title: "Within budget", text: `${money(a.remaining)} was left over in ${monthLabel(a.month, true)}.` });
  }

  // 3. Pro-rated first month (joined / started mid-month).
  if (a.prorated && monthOf(a.budget.startDate) === a.month) {
    out.push({
      id: "prorated",
      tone: "info",
      title: `Pro-rated: ${a.activeDays} of ${a.totalDays} days`,
      text: `The budget started on ${o.date(a.budget.startDate)}, so this month counts ${a.proratePct}% of it: ${money(a.base)} of ${money(a.budget.amount)}. From next month the full amount applies.`,
    });
  }

  // 4. Rollover.
  if (a.carry > 0) {
    out.push({ id: "carry", tone: "info", title: `${money(a.carry)} carried over`, text: `Money left from earlier months is added to this month's budget.` });
  }

  // 5. Rising trend.
  if (a.trendPct !== null && a.trendPct >= 8 && a.status !== "over") {
    out.push({
      id: "trend-up",
      tone: "warning",
      title: "Spending is rising",
      text: `${a.category ? `Spending on ${a.name}` : "Your spending"} has grown about ${Math.round(a.trendPct)}% a month over the last ${a.history.length} months. Look at what changed before it overtakes the budget.`,
    });
  } else if (a.trendPct !== null && a.trendPct <= -8) {
    out.push({ id: "trend-down", tone: "good", title: "Spending is falling", text: `Down about ${Math.round(-a.trendPct)}% a month over the last ${a.history.length} months. Nice work.` });
  }

  // 6. Budget far above what's actually spent: room to trim.
  const recent = a.history.filter((h) => !h.beforeStart).slice(-3);
  if (recent.length >= 3 && recent.every((h) => !h.over) && a.usual !== null && a.usual < a.budget.amount * 0.7) {
    const lower = niceRound(a.usual * 1.1);
    if (lower < a.budget.amount) {
      out.push({
        id: "trim",
        tone: "info",
        title: "Room to trim",
        text: `You've stayed under this budget for ${recent.length} months and usually spend about ${money(a.usual)}. A budget of ${money(lower)} would free ${money(a.budget.amount - lower)} a month to save.`,
        action: { kind: "lower", amount: lower },
      });
    }
  }

  // 7. One big expense eating the budget.
  const big = a.topExpenses[0];
  if (big && a.limit > 0 && big.amount >= a.limit * 0.4 && a.spent > 0) {
    out.push({
      id: "big",
      tone: "info",
      title: "One big expense",
      text: `“${big.particular}” (${money(big.amount)} on ${o.date(big.expenseDate)}) used ${fmtPct(pct(big.amount, a.limit))} of the budget.`,
    });
  }
  return out;
}

/* Whole page --------------------------------------------------------------- */

export interface UnbudgetedSuggestion {
  category: Category;
  usual: number;
  months: number;
  suggested: number;
  thisMonth: number;
}

export interface OverviewPoint {
  month: MonthKey;
  label: string;
  budgeted: number;
  spent: number;
  /** Before the budgets started: compared with today's amounts */
  estimated: boolean;
}

export interface BudgetOverview {
  items: BudgetAnalysis[];
  overall: BudgetAnalysis | null;
  /** Category budgets added up */
  totals: { limit: number; spent: number; remaining: number; usedPct: number; projected: number; safeDaily: number; daysLeft: number };
  /** 0–100 */
  health: number | null;
  counts: Record<BudgetStatus, number>;
  /** Spent this month in categories without a budget */
  unbudgetedSpent: number;
  suggestions: UnbudgetedSuggestion[];
  /** Budgeted vs spent per month (category budgets), oldest first, ending with the chosen month */
  trend: OverviewPoint[];
  notices: Insight[];
}

const STATUS_SCORE: Record<BudgetStatus, number | null> = { ok: 100, warning: 70, risk: 40, over: 0, upcoming: null };
const STATUS_ORDER: Record<BudgetStatus, number> = { over: 0, risk: 1, warning: 2, ok: 3, upcoming: 4 };

export function analyzeAll(budgets: Budget[], categories: Category[], points: ExpensePoint[], o: AnalyzeOptions): BudgetOverview {
  const idx = indexSpending(points);
  const cats = new Map(categories.map((c) => [c.id, c]));
  const items: BudgetAnalysis[] = [];
  let overall: BudgetAnalysis | null = null;
  for (const b of budgets) {
    if (!b.categoryId) {
      overall = analyzeBudget(b, null, idx, o);
      continue;
    }
    const c = cats.get(b.categoryId);
    if (!c || c.type !== "NORMAL") continue;
    items.push(analyzeBudget(b, c, idx, o));
  }
  items.sort((x, y) => STATUS_ORDER[x.status] - STATUS_ORDER[y.status] || y.usedPct - x.usedPct || x.name.localeCompare(y.name));

  const active = items.filter((i) => i.status !== "upcoming");
  const sum = (f: (i: BudgetAnalysis) => number) => r2(active.reduce((t, i) => t + f(i), 0));
  const limit = sum((i) => i.limit);
  const spent = sum((i) => i.spent);
  const isCurrent = o.month === monthOf(o.today);
  const daysLeft = isCurrent ? dayDiff(o.today, monthEnd(o.month)) + 1 : 0;
  const totals = {
    limit,
    spent,
    remaining: r2(limit - spent),
    usedPct: pct(spent, limit),
    projected: sum((i) => i.projected),
    safeDaily: daysLeft ? r2(Math.max(0, limit - spent) / daysLeft) : 0,
    daysLeft,
  };

  const scored = [...items, ...(overall ? [overall] : [])].map((i) => STATUS_SCORE[i.status]).filter((n): n is number => n !== null);
  const health = scored.length ? Math.round(scored.reduce((a, b) => a + b, 0) / scored.length) : null;
  const counts: Record<BudgetStatus, number> = { over: 0, risk: 0, warning: 0, ok: 0, upcoming: 0 };
  for (const i of items) counts[i.status]++;

  // Categories without a budget.
  const budgeted = new Set(budgets.map((b) => b.categoryId).filter(Boolean) as string[]);
  const mStart = monthStart(o.month);
  const lastDay = isCurrent ? o.today : monthEnd(o.month);
  let unbudgetedSpent = 0;
  const suggestions: UnbudgetedSuggestion[] = [];
  for (const c of categories) {
    if (c.type !== "NORMAL" || budgeted.has(c.id)) continue;
    const thisMonth = spentBetween(idx, c.id, mStart, lastDay);
    unbudgetedSpent += thisMonth;
    const probe: Scope = { key: c.id, amount: 0, startDate: "9999-12-31", rollover: false };
    const hist = historyFor(idx, probe, o.month, o.earliest, 3);
    const withSpend = hist.filter((h) => h.spent > 0);
    const usual = usualSpend(hist);
    if (withSpend.length >= 2 && usual && usual > 0) suggestions.push({ category: c, usual, months: hist.length, suggested: niceRound(usual * 1.05), thisMonth });
  }
  suggestions.sort((a, b) => b.usual - a.usual);

  // Budgeted vs spent over the last 6 months (category budgets that existed in each month).
  const trend: OverviewPoint[] = [];
  const floor = monthOf(maxKey(o.earliest, idx.firstDay ?? o.earliest));
  for (let k = addMonths(o.month, -5); k <= o.month; k = addMonths(k, 1)) {
    if (k < floor) continue;
    let b = 0;
    let sp = 0;
    let estimated = false;
    for (const it of items) {
      const sc: Scope = { key: it.budget.categoryId!, amount: it.budget.amount, startDate: it.budget.startDate, rollover: it.budget.rollover };
      if (k === o.month) {
        if (it.status === "upcoming") continue;
        b += it.limit;
        sp += it.spent;
        continue;
      }
      const f = monthFigures(idx, sc, k, carryInto(idx, sc, k), idx.firstDay);
      if (!f) continue;
      if (f.beforeStart) estimated = true;
      b += f.limit;
      sp += f.spent;
    }
    if (b > 0 || sp > 0) trend.push({ month: k, label: monthLabel(k), budgeted: r2(b), spent: r2(sp), estimated });
  }

  const notices: Insight[] = [];
  if (overall && overall.status !== "upcoming" && limit > overall.limit * 1.001) {
    notices.push({
      id: "sum-over-overall",
      tone: "warning",
      title: "Category budgets exceed the overall budget",
      text: `Your category budgets add up to ${o.money(limit)} this month, more than the overall budget of ${o.money(overall.limit)}. Lower some of them or raise the overall budget, otherwise you can stay within every category and still overspend.`,
    });
  }
  if (unbudgetedSpent > 0 && limit > 0 && unbudgetedSpent >= limit * 0.25) {
    notices.push({
      id: "unbudgeted",
      tone: "info",
      title: `${o.money(unbudgetedSpent)} spent outside your budgets`,
      text: `That's ${fmtPct(pct(unbudgetedSpent, spent + unbudgetedSpent))} of this month's spending in categories without a budget. Add budgets for the bigger ones to see the full picture.`,
    });
  }

  return { items, overall, totals, health, counts, unbudgetedSpent: r2(unbudgetedSpent), suggestions: suggestions.slice(0, 6), trend, notices };
}

/** What the history says for a category (or everything) before a budget is set: shown in the budget form. */
export function suggestionFor(categoryId: string | null, points: ExpensePoint[], o: Pick<AnalyzeOptions, "today" | "earliest">) {
  const idx = indexSpending(points);
  const probe: Scope = { key: categoryId ?? ALL, amount: 0, startDate: "9999-12-31", rollover: false };
  const hist = historyFor(idx, probe, monthOf(o.today), o.earliest, 6);
  const usual = usualSpend(hist);
  const thisMonth = spentBetween(idx, probe.key, monthStart(monthOf(o.today)), o.today);
  if (usual === null || !hist.some((h) => h.spent > 0)) return { usual: null, suggested: null, months: hist.length, thisMonth, history: hist };
  return { usual, suggested: niceRound(usual * 1.05), months: hist.length, thisMonth, history: hist };
}

/** Days left in the month and the pro-rated share if a budget started on `startDate` (for the form preview). */
export function prorateFor(amount: number, startDate: string) {
  const m = monthOf(startDate);
  const totalDays = daysInMonth(m);
  const activeDays = dayDiff(startDate, monthEnd(m)) + 1;
  return { totalDays, activeDays, pct: Math.round((activeDays / totalDays) * 100), amount: r2((amount * activeDays) / totalDays) };
}
