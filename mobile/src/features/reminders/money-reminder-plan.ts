import { addDays, differenceInCalendarDays, format, parseISO } from "date-fns";
import { bookTotals } from "@/lib/party";
import { savingProgress } from "@/lib/savings";
import type { CashEntry, LoanEntry, Party, Saving } from "@/lib/types";

/*
 * Phone notifications planned from the data on the phone (pure, so it can be
 * tested), scheduled by money-reminders.ts. Like the EMI reminders they work
 * offline and for encrypted accounts (the server never sees the amounts), and
 * are planned again whenever the data changes or the app opens, so a reminder
 * for something already done (money put in, loan settled) is taken away.
 *
 *  Savings (each Savings with a monthly amount still to put in):
 *    the 1st at 10:00: "Put ₹2,500 into Goa trip this month";
 *    the 20th at 19:00: still something left this month → a gentle follow-up;
 *    14 and 3 days before the target date, while the target isn't reached.
 *  Loans with a due date, not settled:
 *    3 days and 1 day before, on the day (10:00), then 1, 7 and 14 days after.
 *  Credit Book: Monday 10:00, what customers owe you (and what you owe suppliers).
 *
 * iOS keeps at most 64 scheduled notifications per app: the EMI reminders take
 * 36, these at most 24, and the daily reminder one.
 */

export const SAVING_PREFIX = "sav:";
export const LOAN_PREFIX = "loan:";
export const BOOK_PREFIX = "book:";
export const WINDOW_DAYS = 35;
export const MAX_SAVING = 8;
export const MAX_LOAN = 14;
export const MAX_BOOK = 2;

export type MoneyReminderGroup = "savings" | "loans";

export interface MoneyReminder {
  id: string;
  group: MoneyReminderGroup;
  at: Date;
  title: string;
  body: string;
  /** Screen to open when tapped */
  url: string;
}

const dayKey = (d: Date) => format(d, "yyyy-MM-dd");
const at = (d: Date, hour: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), hour, 0, 0, 0);
const inWindow = (when: Date, now: Date) => when > now && when <= addDays(now, WINDOW_DAYS);
const firstOfMonth = (d: Date, plus = 0) => new Date(d.getFullYear(), d.getMonth() + plus, 1);

const SAVINGS_URL = "/budgets?section=savings";
const LOANS_URL = "/cash?section=loans";
const BOOK_URL = "/credit-book";

export function planSavingReminders(savings: Saving[], cash: CashEntry[], now: Date, money: (n: number) => string): MoneyReminder[] {
  const today = dayKey(now);
  const out: MoneyReminder[] = [];
  for (const s of savings) {
    const p = savingProgress(s, cash, today);
    if (p.reached) continue;
    if (p.perMonth > 0) {
      // This month: the 1st (if still ahead) and the 20th, only while something is left to put in.
      if (p.monthLeft > 0) {
        const first = at(firstOfMonth(now), 10);
        if (inWindow(first, now))
          out.push({ id: `${SAVING_PREFIX}${s.id}:${dayKey(first)}`, group: "savings", at: first, title: `Savings: ${s.name}`, body: `Put ${money(p.monthLeft)} in this month to stay on track.`, url: SAVINGS_URL });
        const late = at(new Date(now.getFullYear(), now.getMonth(), 20), 19);
        if (inWindow(late, now))
          out.push({
            id: `${SAVING_PREFIX}${s.id}:${dayKey(late)}`,
            group: "savings",
            at: late,
            title: `${money(p.monthLeft)} left for ${s.name}`,
            body: p.savedThisMonth > 0 ? `You've put in ${money(p.savedThisMonth)} this month. A little more keeps you on track.` : "Nothing put in yet this month. Add some before the month ends?",
            url: SAVINGS_URL,
          });
      }
      // Next month's 1st (re-planned with the real amount when the app opens next month).
      const next = at(firstOfMonth(now, 1), 10);
      if (inWindow(next, now))
        out.push({ id: `${SAVING_PREFIX}${s.id}:${dayKey(next)}`, group: "savings", at: next, title: `Savings: ${s.name}`, body: `New month: put ${money(p.perMonth)} in to stay on track.`, url: SAVINGS_URL });
    }
    // The target date is close and the target isn't reached.
    if (s.targetDate && p.target) {
      const due = parseISO(s.targetDate);
      for (const before of [14, 3]) {
        const when = at(addDays(due, -before), 10);
        if (!inWindow(when, now)) continue;
        out.push({
          id: `${SAVING_PREFIX}${s.id}:target:${before}`,
          group: "savings",
          at: when,
          title: before === 14 ? `2 weeks left for ${s.name}` : `${s.name}: 3 days to go`,
          body: `${money(p.toGo)} still to reach ${money(p.target)} by ${format(due, "d MMM")}.`,
          url: SAVINGS_URL,
        });
      }
    }
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, MAX_SAVING);
}

function loanTitle(l: LoanEntry, money: (n: number) => string) {
  return l.type === "LENT" ? `${l.person} owes you ${money(l.outstanding)}` : `You owe ${l.person} ${money(l.outstanding)}`;
}

function loanBody(daysLeft: number, dueShort: string, lent: boolean) {
  if (daysLeft < 0) return lent ? `It was due on ${dueShort}. Time to remind them?` : `It was due on ${dueShort}. Pay it back or set a new date.`;
  if (daysLeft === 0) return lent ? "Due today. Tap to see it or record a payment." : "Due today. Tap to record the payment.";
  if (daysLeft === 1) return `Due tomorrow (${dueShort}).`;
  return `Due in ${daysLeft} days (${dueShort}).`;
}

export function planLoanReminders(loans: LoanEntry[], now: Date, money: (n: number) => string): MoneyReminder[] {
  const out: MoneyReminder[] = [];
  for (const l of loans) {
    if (l.settled || !(l.outstanding > 0) || !l.dueDate || l.id.startsWith("local_")) continue;
    const due = parseISO(l.dueDate);
    const dueShort = format(due, "d MMM");
    for (const offset of [-3, -1, 0, 1, 7, 14]) {
      const when = at(addDays(due, offset), 10);
      if (!inWindow(when, now)) continue;
      const daysLeft = differenceInCalendarDays(due, when);
      out.push({
        id: `${LOAN_PREFIX}${l.id}:${dayKey(when)}`,
        group: "loans",
        at: when,
        title: daysLeft < 0 ? `Overdue: ${loanTitle(l, money)}` : loanTitle(l, money),
        body: loanBody(daysLeft, dueShort, l.type === "LENT"),
        url: LOANS_URL,
      });
    }
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, MAX_LOAN);
}

/** The next two Mondays at 10:00 (not today's if it has passed). */
function nextMondays(now: Date): Date[] {
  const out: Date[] = [];
  for (let i = 0; out.length < 2 && i < 15; i++) {
    const d = addDays(now, i);
    if (d.getDay() !== 1) continue;
    const when = at(d, 10);
    if (when > now) out.push(when);
  }
  return out;
}

export function planBookReminders(parties: Party[], now: Date, money: (n: number) => string): MoneyReminder[] {
  if (!parties.length) return [];
  const customers = bookTotals(parties.filter((p) => p.book === "IN"));
  const suppliers = bookTotals(parties.filter((p) => p.book === "OUT"));
  if (customers.owed <= 0 && suppliers.owed <= 0) return [];
  const who = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  let title: string;
  let body: string;
  if (customers.owed > 0) {
    title = `${money(customers.owed)} to collect`;
    body = `${who(customers.open, "customer still owes", "customers still owe")} you. Tap to send a reminder.`;
    if (suppliers.owed > 0) body += ` You owe suppliers ${money(suppliers.owed)}.`;
  } else {
    title = `You owe suppliers ${money(suppliers.owed)}`;
    body = `${who(suppliers.open, "supplier", "suppliers")} to pay. Tap to see the Credit Book.`;
  }
  return nextMondays(now)
    .slice(0, MAX_BOOK)
    .map((when) => ({ id: `${BOOK_PREFIX}${dayKey(when)}`, group: "loans" as const, at: when, title: `Credit Book: ${title}`, body, url: BOOK_URL }));
}

