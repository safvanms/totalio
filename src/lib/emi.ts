import { differenceInCalendarDays, parseISO } from "date-fns";
import { addMonths, monthOf, type MonthKey } from "./budget";
import type { Emi, EmiPayment } from "./types";

/*
 * EMIs & monthly bills: pure logic shared by the website and the app.
 *
 * Every month from startMonth to endMonth (bills: no end) is one instalment,
 * due on dueDay, or the month's last day when the month is shorter (31 → 28 Feb).
 * A reminder shows for `remindDays` days ending on the due date (5 → the 1st to
 * the 5th for a 5th due date) until it is marked paid; after the due date it
 * shows as overdue.
 */

type Plan = Pick<Emi, "kind" | "startMonth" | "endMonth" | "dueDay" | "remindDays" | "closedAt"> & { payments: Pick<EmiPayment, "month">[] };

const daysInMonth = (m: MonthKey) => {
  const [y, mo] = m.split("-").map(Number);
  return new Date(Date.UTC(y, mo, 0)).getUTCDate();
};

/** "YYYY-MM-DD" the instalment of `month` is due. */
export function dueDateOf(month: MonthKey, dueDay: number): string {
  const d = Math.min(Math.max(1, dueDay), daysInMonth(month));
  return `${month}-${String(d).padStart(2, "0")}`;
}

/** Months from a to b inclusive (empty when b < a). */
function monthsBetween(a: MonthKey, b: MonthKey): MonthKey[] {
  const out: MonthKey[] = [];
  for (let m = a; m <= b && out.length < 600; m = addMonths(m, 1)) out.push(m);
  return out;
}

/** Every instalment month of an EMI; bills run up to `until` (default: the month after today's). */
export function scheduleMonths(e: Plan, today: string, until?: MonthKey): MonthKey[] {
  const last = e.endMonth ?? until ?? addMonths(monthOf(today), 1);
  return monthsBetween(e.startMonth, last);
}

const paidSet = (e: Plan) => new Set(e.payments.map((p) => p.month));

export type InstalmentState = "paid" | "later" | "reminder" | "today" | "overdue";

export interface Instalment {
  month: MonthKey;
  dueDate: string;
  state: InstalmentState;
  /** Days until the due date (negative: overdue by that many days) */
  daysLeft: number;
}

function instalment(e: Plan, month: MonthKey, today: string, paid: Set<string>): Instalment {
  const dueDate = dueDateOf(month, e.dueDay);
  const daysLeft = differenceInCalendarDays(parseISO(dueDate), parseISO(today));
  const state: InstalmentState = paid.has(month)
    ? "paid"
    : daysLeft < 0
      ? "overdue"
      : daysLeft === 0
        ? "today"
        : daysLeft < e.remindDays
          ? "reminder"
          : "later";
  return { month, dueDate, state, daysLeft };
}

export interface EmiSummary {
  /** Paid instalments */
  paidCount: number;
  /** Instalments in total (null for bills) */
  totalCount: number | null;
  /** Unpaid instalments still to come, including overdue ones (null for bills) */
  remaining: number | null;
  /** Money still to pay (null for bills) */
  leftAmount: number | null;
  /** All paid, or closed early */
  completed: boolean;
  closed: boolean;
  /** The instalment to deal with now: the oldest unpaid one that is due or overdue, else the next one. Null when completed. */
  current: Instalment | null;
  /** Unpaid instalments whose reminder period has started (overdue first), for the reminder cards */
  due: Instalment[];
  /** The instalment of this calendar month (null when none) */
  thisMonth: Instalment | null;
  /** Last instalment month (null for bills) */
  lastMonth: MonthKey | null;
}

export function emiSummary(e: Plan & { amount: number }, today: string): EmiSummary {
  const paid = paidSet(e);
  const closed = !!e.closedAt;
  const months = scheduleMonths(e, today);
  const list = months.map((m) => instalment(e, m, today, paid));
  const paidCount = list.filter((i) => i.state === "paid").length;
  const unpaid = list.filter((i) => i.state !== "paid");
  const isEmi = e.kind === "EMI" && !!e.endMonth;
  const completed = closed || (isEmi && unpaid.length === 0);
  // Bills: only instalments up to this month count as due (next month's shows once its reminder starts).
  const due = completed ? [] : unpaid.filter((i) => i.state === "overdue" || i.state === "today" || i.state === "reminder");
  const current = completed ? null : (due[0] ?? unpaid[0] ?? null);
  const thisMonth = list.find((i) => i.month === monthOf(today)) ?? null;
  return {
    paidCount,
    totalCount: isEmi ? months.length : null,
    remaining: isEmi ? (closed ? 0 : unpaid.length) : null,
    leftAmount: isEmi ? (closed ? 0 : Math.round(unpaid.length * e.amount * 100) / 100) : null,
    completed,
    closed,
    current,
    due,
    thisMonth,
    lastMonth: isEmi ? e.endMonth : null,
  };
}

/**
 * The first instalment for a new EMI or bill: this month if its due date
 * hasn't passed yet, otherwise next month.
 */
export function firstMonthFor(dueDay: number, today: string): MonthKey {
  const m = monthOf(today);
  return dueDateOf(m, dueDay) >= today ? m : addMonths(m, 1);
}

/** endMonth for `count` instalments starting at `start`. */
export const endMonthFor = (start: MonthKey, count: number): MonthKey => addMonths(start, Math.max(1, Math.floor(count)) - 1);

/**
 * Editing "months left": the new last month, counted from the oldest unpaid
 * instalment (or the month after the last paid one).
 */
export function endMonthForRemaining(e: Plan, remaining: number, today: string): MonthKey {
  const paid = paidSet(e);
  const months = scheduleMonths(e, today);
  const firstUnpaid = months.find((m) => !paid.has(m));
  const from = firstUnpaid ?? addMonths(months[months.length - 1] ?? e.startMonth, 1);
  return endMonthFor(from, remaining);
}

/** Expense line written when an instalment is paid, e.g. "Bike loan EMI · Jan 2027". */
export function emiExpenseTitle(e: Pick<Emi, "kind" | "name">, month: MonthKey): string {
  const [y, m] = month.split("-").map(Number);
  const label = new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
  const title = `${e.name}${e.kind === "EMI" && !/\bemi\b/i.test(e.name) ? " EMI" : ""} · ${label}`;
  return title.slice(0, 120);
}

/** Reminders across all EMIs and bills, most urgent first. */
export function dueReminders<T extends Plan & { amount: number; id: string }>(emis: T[], today: string): { emi: T; item: Instalment }[] {
  return emis
    .flatMap((emi) => emiSummary(emi, today).due.map((item) => ({ emi, item })))
    .sort((a, b) => a.item.daysLeft - b.item.daysLeft);
}
