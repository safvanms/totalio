import { format, parseISO } from "date-fns";
import { daysInRange, eachDayKey } from "./dates";
import { fromMinor, MAX_AMOUNT, toMinor } from "./money";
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

type Entry = Pick<CashEntry, "id" | "title" | "amount" | "startDate" | "endDate"> & Partial<Pick<CashEntry, "sourceType" | "bankName" | "transferId" | "savingId">>;

/**
 * Transfers between accounts (contra entries) are two linked rows: a negative
 * one for the account the money leaves and a positive one for the account it
 * arrives in. The pair adds up to 0, so the combined balance never changes;
 * only the split between accounts does. A transfer never starts a period of
 * its own: it only counts inside a period that money was added for.
 */
export const isTransfer = (e: { transferId?: string | null }) => !!e.transferId;

/** Money entries are positive; only the half of a transfer the money leaves is negative. */
export const isValidCashAmount = (c: { amount: number; transferId?: string | null }) =>
  Number.isFinite(c.amount) && c.amount !== 0 && Math.abs(c.amount) <= MAX_AMOUNT && (c.amount > 0 || !!c.transferId);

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
  let pool = started.filter((e) => e.endDate >= today && !isTransfer(e));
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
      /** Put into Savings in the period, less what was taken out (it left the accounts, but isn't spending) */
      saved: number;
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
  const additions = entries.filter((e) => !isTransfer(e));
  if (!additions.length) return { state: "none" };
  const w = activeCashWindow(entries, today);
  if (!w) {
    const upcoming = additions.filter((e) => e.startDate > today).sort((a, b) => (a.startDate < b.startDate ? -1 : 1))[0] ?? null;
    const lastEnded = additions.filter((e) => e.endDate < today).sort((a, b) => (a.endDate > b.endDate ? -1 : 1))[0] ?? null;
    return { state: "inactive", upcoming, lastEnded };
  }
  // Savings rows are kept apart so "Added" stays what was added; transfers between accounts add up to 0.
  // `0 -` rather than a bare minus, so nothing saved is 0 and not -0 (shown as "-₹0").
  const savedMinor = 0 - w.entries.filter((e) => e.savingId).reduce((s, e) => s + toMinor(e.amount), 0);
  const addedMinor = w.entries.filter((e) => !e.savingId).reduce((s, e) => s + toMinor(e.amount), 0);
  const spentMinor = points.filter((p) => p.expenseDate >= w.from && p.expenseDate <= w.to).reduce((s, p) => s + toMinor(p.amount), 0);
  const balanceMinor = addedMinor - savedMinor - spentMinor;
  return {
    state: "active",
    from: w.from,
    to: w.to,
    entries: w.entries,
    added: fromMinor(addedMinor),
    saved: fromMinor(savedMinor),
    spent: fromMinor(spentMinor),
    balance: fromMinor(balanceMinor),
    cashInHand: fromMinor(Math.max(0, balanceMinor)),
    overspent: fromMinor(Math.max(0, -balanceMinor)),
    daysLeft: daysInRange(today, w.to),
    // Used up: spent, plus what went into Savings.
    spentShare: addedMinor ? Math.min(1, Math.max(0, spentMinor + savedMinor) / addedMinor) : 1,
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
  /** Money added to it (transfers not included) */
  added: number;
  /** Moved in from other accounts */
  transferredIn: number;
  /** Moved out to other accounts */
  transferredOut: number;
  spent: number;
  /** added + in − out − spent; negative when more was spent from it than it had */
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
  const rows = new Map<string, { opt: SourceOption; added: number; tin: number; tout: number; spent: number }>();
  const row = (s: Partial<MoneySource>) => {
    const opt = toOption(s);
    let r = rows.get(opt.key);
    if (!r) rows.set(opt.key, (r = { opt, added: 0, tin: 0, tout: 0, spent: 0 }));
    return r;
  };
  for (const e of position.entries as (Entry & Partial<MoneySource>)[]) {
    const m = toMinor(e.amount);
    if (!isTransfer(e)) row(e).added += m;
    else if (m >= 0) row(e).tin += m;
    else row(e).tout -= m;
  }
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
      transferredIn: fromMinor(r.tin),
      transferredOut: fromMinor(r.tout),
      spent: fromMinor(r.spent),
      balance: fromMinor(r.added + r.tin - r.tout - r.spent),
    };
  });
}

/** Money an account would be short of if these expenses were added. */
export interface Shortfall {
  key: string;
  label: string;
  /** What the account has left now (can be 0 or negative) */
  available: number;
  /** Total of the new expenses paid from it */
  needed: number;
  /** needed − available */
  short: number;
}

/**
 * The accounts that don't have enough money for these new expenses, in the
 * period that covers today. Expenses dated outside that period, and accounts
 * nobody tracks money for (no period active), are not checked.
 *
 * `replacing` is the id of an expense being edited: its current amount is
 * given back to its account first, so editing ₹100 to ₹120 only needs ₹20 more.
 */
export function fundsShortfalls(
  position: CashPosition,
  points: (Pick<ExpensePoint, "amount" | "expenseDate"> & Partial<Pick<ExpensePoint, "id">> & Partial<MoneySource>)[],
  rows: (Pick<ExpensePoint, "amount" | "expenseDate"> & Partial<MoneySource>)[],
  opts: { replacing?: string | null } = {},
): Shortfall[] {
  if (position.state !== "active") return [];
  const kept = opts.replacing ? points.filter((p) => p.id !== opts.replacing) : points;
  const balances = new Map(balancesBySource(position, kept).map((b) => [b.key, b]));
  const needed = new Map<string, { opt: SourceOption; minor: number }>();
  for (const r of rows) {
    if (r.expenseDate < position.from || r.expenseDate > position.to) continue;
    const opt = toOption(r);
    const n = needed.get(opt.key) ?? { opt, minor: 0 };
    n.minor += toMinor(r.amount);
    needed.set(opt.key, n);
  }
  const out: Shortfall[] = [];
  for (const [key, n] of needed) {
    const available = toMinor(balances.get(key)?.balance ?? 0);
    if (n.minor > available) {
      out.push({ key, label: n.opt.label, available: fromMinor(available), needed: fromMinor(n.minor), short: fromMinor(n.minor - available) });
    }
  }
  return out;
}

/**
 * Last day a payment received on `date` should count for: the end of the
 * period already covering that date, else the end of that month.
 */
export function periodEndFor(entries: Entry[], date: string): string {
  const w = activeCashWindow(entries, date);
  if (w && w.to >= date) return w.to;
  const [y, m] = date.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${date.slice(0, 7)}-${String(last).padStart(2, "0")}`;
}
