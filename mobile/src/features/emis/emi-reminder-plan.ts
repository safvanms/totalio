import { addDays, differenceInCalendarDays, format, parseISO } from "date-fns";
import { addMonths, monthOf } from "@/lib/budget";
import { dueDateOf, emiSummary, scheduleMonths } from "@/lib/emi";
import type { Emi } from "@/lib/types";

/*
 * Which phone notifications the EMIs & bills need (pure, so it can be tested).
 * For every unpaid instalment: one a day at 9:00 from the first reminder day
 * up to the due date, plus one "overdue" nudge the day after, within the next
 * WINDOW_DAYS days. They are re-planned whenever the list changes or the app
 * opens, so the window keeps moving forward.
 */

export const EMI_NOTIFICATION_PREFIX = "emi:";
/** Local time the reminders arrive */
export const REMINDER_HOUR = 9;
export const WINDOW_DAYS = 35;
/** iOS keeps at most 64 scheduled notifications per app: 36 here, the rest for the daily, Savings, loan and Credit Book reminders (features/reminders). */
export const MAX_REMINDERS = 36;

export interface PlannedReminder {
  id: string;
  at: Date;
  title: string;
  body: string;
  emiId: string;
  month: string;
  /** Screen to open when tapped */
  url: string;
}

const dayKey = (d: Date) => format(d, "yyyy-MM-dd");

/** "Bike loan EMI", "House rent" */
export const emiLabel = (e: Pick<Emi, "kind" | "name">) => `${e.name}${e.kind === "EMI" && !/\bemi\b/i.test(e.name) ? " EMI" : ""}`;

function titleFor(label: string, daysLeft: number) {
  if (daysLeft < 0) return `${label} is overdue`;
  if (daysLeft === 0) return `${label} due today`;
  if (daysLeft === 1) return `${label} due tomorrow`;
  return `${label} due in ${daysLeft} days`;
}

export function planEmiReminders(emis: Emi[], now: Date, money: (n: number) => string): PlannedReminder[] {
  const today = dayKey(now);
  const until = addDays(now, WINDOW_DAYS);
  const out: PlannedReminder[] = [];
  for (const e of emis) {
    if (e.id.startsWith("local_")) continue; // not on the server yet; planned once it syncs
    if (emiSummary(e, today).completed) continue;
    const paid = new Set(e.payments.map((p) => p.month));
    // Bills run on with no end: look two months ahead (enough for the window).
    for (const month of scheduleMonths(e, today, addMonths(monthOf(today), 2))) {
      if (paid.has(month)) continue;
      const dueKey = dueDateOf(month, e.dueDay);
      const due = parseISO(dueKey);
      const lead = Math.max(1, e.remindDays) - 1;
      const dueShort = format(due, "d MMM");
      for (let d = addDays(due, -lead); d <= addDays(due, 1); d = addDays(d, 1)) {
        const at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), REMINDER_HOUR, 0, 0, 0);
        if (at <= now || at > until) continue;
        const daysLeft = differenceInCalendarDays(due, d);
        out.push({
          id: `${EMI_NOTIFICATION_PREFIX}${e.id}:${month}:${dayKey(d)}`,
          at,
          title: titleFor(emiLabel(e), daysLeft),
          body: daysLeft < 0 ? `${money(e.amount)} was due on ${dueShort}. Tap to mark it paid.` : `${money(e.amount)} due on ${dueShort}. Tap to mark it paid.`,
          emiId: e.id,
          month,
          url: `/budgets?emi=${encodeURIComponent(e.id)}&month=${month}`,
        });
      }
    }
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, MAX_REMINDERS);
}
