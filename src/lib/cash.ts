import { format, parseISO } from "date-fns";
import { daysInRange, eachDayKey } from "./dates";
import { fromMinor, toMinor } from "./money";
import type { CashEntry, ExpensePoint } from "./types";
import { distinctSources, toOption, type MoneySource, type SourceOption } from "./sources";

/*
 * "Cash in hand"
 *
 * Money is added for a period (e.g. Salary, 1–31 Jan). Every expense dated
 * inside the period is deducted from it. Additions whose periods overlap form
 * one pool: a ₹5,000 bonus for 10–31 Jan joins the salary's pool, so the
 * expenses of 1–31 Jan come out of ₹30,000 combined.
 *
 * The pool shown is the one covering *today*. Once its last day has passed,
 * nothing carries over to the next period.
 */

type Entry = Pick<CashEntry, "id" | "title" | "amount" | "startDate" | "endDate"> & Partial<Pick<CashEntry, "sourceType" | "bankName">>;

export interface CashWindow {
  from: string;
  to: string;
  entries: Entry[];
}

/**
 * The pool of additions that applies today: every addition whose period
 * contains today, plus (repeatedly) any already-started addition that
 * overlaps that combined period. Additions that start in the future are
 * not counted until their first day.
 */
export function activeCashWindow(entries: Entry[], today: string): CashWindow | null {
  const started = entries.filter((e) => e.startDate <= today);
  let pool = started.filter((e) => e.endDate >= today);
  if (!pool.length) return null;
  let from = pool.reduce((m, e) => (e.startDate < m ? e.startDate : m), pool[0].startDate);
  let to = pool.reduce((m, e) => (e.endDate > m ? e.endDate : m), pool[0].endDate);
  for (;;) {
    const grown = started.filter((e) => e.startDate <= to && e.endDate >= from);
    if (grown.length === pool.length) break;
    pool = grown;
    from = pool.reduce((m, e) => (e.startDate < m ? e.startDate : m), from);
    to = pool.reduce((m, e) => (e.endDate > m ? e.endDate : m), to);
  }
  pool.sort((a, b) => (a.startDate === b.startDate ? b.amount - a.amount : a.startDate < b.startDate ? -1 : 1));
  return { from, to, entries: pool };
}

export type CashPosition =
  /** Money has never been added. */
  | { state: "none" }
  /** Money was added before (or will be), but no period covers today. */
  | { state: "inactive"; upcoming: Entry | null; lastEnded: Entry | null }
  | {
      state: "active";
      from: string;
      to: string;
      entries: Entry[];
      added: number;
      spent: number;
      /** added − spent; can be negative */
      balance: number;
      /** never below 0 */
      cashInHand: number;
      /** spending beyond the cash added (0 when within budget) */
      overspent: number;
      /** days left in the period including today */
      daysLeft: number;
      spentShare: number;
    };

export function cashPosition(entries: Entry[], points: Pick<ExpensePoint, "amount" | "expenseDate">[], today: string): CashPosition {
  if (!entries.length) return { state: "none" };
  const w = activeCashWindow(entries, today);
  if (!w) {
    const upcoming = entries.filter((e) => e.startDate > today).sort((a, b) => (a.startDate < b.startDate ? -1 : 1))[0] ?? null;
    const lastEnded = entries.filter((e) => e.endDate < today).sort((a, b) => (a.endDate > b.endDate ? -1 : 1))[0] ?? null;
    return { state: "inactive", upcoming, lastEnded };
  }
  const addedMinor = w.entries.reduce((s, e) => s + toMinor(e.amount), 0);
  const spentMinor = points.filter((p) => p.expenseDate >= w.from && p.expenseDate <= w.to).reduce((s, p) => s + toMinor(p.amount), 0);
  const balanceMinor = addedMinor - spentMinor;
  return {
    state: "active",
    from: w.from,
    to: w.to,
    entries: w.entries,
    added: fromMinor(addedMinor),
    spent: fromMinor(spentMinor),
    balance: fromMinor(balanceMinor),
    cashInHand: fromMinor(Math.max(0, balanceMinor)),
    overspent: fromMinor(Math.max(0, -balanceMinor)),
    daysLeft: daysInRange(today, w.to),
    spentShare: addedMinor ? Math.min(1, spentMinor / addedMinor) : 1,
  };
}

export interface CashSeriesPoint {
  key: string;
  label: string;
  /** cash left at the end of the day (never below 0) */
  total: number;
  cumulative: number;
  count: number;
}

/**
 * Cash left at the end of each day of the active period, from its first day
 * to today (or the last expense, if some are dated later).
 */
export function cashBalanceSeries(
  position: CashPosition,
  points: Pick<ExpensePoint, "amount" | "expenseDate">[],
  today: string,
): CashSeriesPoint[] {
  if (position.state !== "active") return [];
  const inWindow = points.filter((p) => p.expenseDate >= position.from && p.expenseDate <= position.to);
  const lastExpense = inWindow.reduce((m, p) => (p.expenseDate > m ? p.expenseDate : m), today);
  const end = lastExpense > position.to ? position.to : lastExpense;
  const spentByDay = new Map<string, number>();
  for (const p of inWindow) spentByDay.set(p.expenseDate, (spentByDay.get(p.expenseDate) ?? 0) + toMinor(p.amount));
  let spent = 0;
  return eachDayKey(position.from, end).map((day) => {
    spent += spentByDay.get(day) ?? 0;
    const added = position.entries.filter((e) => e.startDate <= day).reduce((s, e) => s + toMinor(e.amount), 0);
    const left = fromMinor(Math.max(0, added - spent));
    return { key: day, label: format(parseISO(day), "d MMM"), total: left, cumulative: left, count: spentByDay.has(day) ? 1 : 0 };
  });
}

export interface SourceBalance {
  key: string;
  label: string;
  sourceType: "CASH" | "BANK";
  bankName: string | null;
  added: number;
  spent: number;
  /** added − spent; negative when more was spent from it than added */
  balance: number;
}

/**
 * The active period's money split by where it is kept (cash in hand, each
 * bank). Expenses count against the source they were paid from; rows from
 * before sources existed are cash in hand. The sum of the balances equals
 * the combined balance of the period.
 */
export function balancesBySource(
  position: CashPosition,
  points: (Pick<ExpensePoint, "amount" | "expenseDate"> & Partial<MoneySource>)[],
): SourceBalance[] {
  if (position.state !== "active") return [];
  const rows = new Map<string, { opt: SourceOption; added: number; spent: number }>();
  const row = (s: Partial<MoneySource>) => {
    const opt = toOption(s);
    let r = rows.get(opt.key);
    if (!r) rows.set(opt.key, (r = { opt, added: 0, spent: 0 }));
    return r;
  };
  for (const e of position.entries as (Entry & Partial<MoneySource>)[]) row(e).added += toMinor(e.amount);
  for (const p of points) if (p.expenseDate >= position.from && p.expenseDate <= position.to) row(p).spent += toMinor(p.amount);
  const order = distinctSources([...rows.values()].map((r) => r.opt)).map((o) => o.key);
  return order.map((k) => {
    const r = rows.get(k)!;
    return {
      key: k,
      label: r.opt.label,
      sourceType: r.opt.sourceType,
      bankName: r.opt.bankName,
      added: fromMinor(r.added),
      spent: fromMinor(r.spent),
      balance: fromMinor(r.added - r.spent),
    };
  });
}
