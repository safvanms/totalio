import { fromMinor, toMinor } from "./money";
import { monthOf } from "./budget";
import type { CashEntry, Saving } from "./types";

/*
 * Savings
 *
 * Saving isn't spending: the money only moves out of an account (cash in
 * hand or a bank) into a Savings. Each move is one money row linked to the
 * Savings (CashEntry.savingId), negative when money goes in (it leaves the
 * account) and positive when it is taken out. Like a transfer it never
 * starts a period and is never an expense, so totals, charts and budgets
 * only count real spending, while the account's balance still goes down.
 */

type Row = Pick<CashEntry, "amount" | "startDate"> & { savingId?: string | null };

export type SavingDirection = "IN" | "OUT";

/** Title of the money row (what the Account page shows). */
export const savingRowTitle = (direction: SavingDirection, name: string) => (direction === "IN" ? `To savings: ${name}` : `From savings: ${name}`).slice(0, 60);

/** The signed amount stored on the money row. */
export const savingRowAmount = (direction: SavingDirection, amount: number) => (direction === "IN" ? -amount : amount);

export const isSavingRow = (c: { savingId?: string | null }) => !!c.savingId;

/** Money rows of one Savings, newest first. */
export function savingRows<T extends Row & Pick<CashEntry, "createdAt">>(cash: T[], savingId: string): T[] {
  return cash
    .filter((c) => c.savingId === savingId)
    .sort((a, b) => b.startDate.localeCompare(a.startDate) || b.createdAt.localeCompare(a.createdAt));
}

/** What is in a Savings: everything put in minus everything taken out (up to `day`, inclusive, when given). */
export function savedIn(cash: Row[], savingId: string, day?: string): number {
  let minor = 0;
  for (const c of cash) if (c.savingId === savingId && (!day || c.startDate <= day)) minor -= toMinor(c.amount);
  return fromMinor(minor);
}

/** Months from `from` to `to` ("YYYY-MM"), both counted; 0 when `to` is earlier. */
export function monthsBetween(from: string, to: string): number {
  const n = (+to.slice(0, 4) - +from.slice(0, 4)) * 12 + (+to.slice(5, 7) - +from.slice(5, 7)) + 1;
  return Math.max(0, n);
}

export interface SavingProgress {
  /** In it now */
  saved: number;
  /** Put in this month, less what was taken out (can be negative) */
  savedThisMonth: number;
  target: number | null;
  /** Still to reach the target (0 without one) */
  toGo: number;
  /** saved / target, 0–1 (0 without a target) */
  share: number;
  reached: boolean;
  /** Months to the target date, this one included (null without a date) */
  monthsLeft: number | null;
  /** The target date has passed and the target isn't reached */
  late: boolean;
  /** This month's amount: the monthly amount set, or what the target and date need */
  perMonth: number;
  /** perMonth − savedThisMonth, never below 0 */
  monthLeft: number;
}

export function savingProgress(s: Pick<Saving, "id" | "target" | "targetDate" | "monthly">, cash: Row[], today: string): SavingProgress {
  const month = monthOf(today);
  const lastMonthEnd = `${month}-00`; // sorts before the 1st of this month
  const saved = savedIn(cash, s.id);
  const before = savedIn(cash, s.id, lastMonthEnd);
  const savedThisMonth = fromMinor(toMinor(saved) - toMinor(before));
  const target = s.target && s.target > 0 ? s.target : null;
  const reached = target !== null && toMinor(saved) >= toMinor(target);
  const toGo = target === null ? 0 : fromMinor(Math.max(0, toMinor(target) - toMinor(saved)));
  const monthsLeft = s.targetDate ? monthsBetween(month, monthOf(s.targetDate)) : null;
  const late = !!s.targetDate && s.targetDate < today && target !== null && !reached;

  let perMonthMinor = 0;
  if (!reached) {
    if (s.monthly && s.monthly > 0) {
      perMonthMinor = toMinor(s.monthly);
      // Never ask for more than what was left to reach the target at the start of the month.
      if (target !== null) perMonthMinor = Math.min(perMonthMinor, Math.max(0, toMinor(target) - toMinor(before)));
    } else if (target !== null && monthsLeft !== null) {
      const left = Math.max(0, toMinor(target) - toMinor(before));
      perMonthMinor = Math.ceil(left / Math.max(1, monthsLeft));
    }
  }
  const perMonth = fromMinor(perMonthMinor);
  return {
    saved,
    savedThisMonth,
    target,
    toGo,
    share: target === null ? 0 : Math.min(1, Math.max(0, saved / target)),
    reached,
    monthsLeft,
    late,
    perMonth,
    monthLeft: fromMinor(Math.max(0, perMonthMinor - toMinor(savedThisMonth))),
  };
}

export interface SavingsSummary {
  /** In all Savings together */
  total: number;
  /** What all Savings ask for this month */
  monthGoal: number;
  /** Put in this month (net, never below 0) */
  monthSaved: number;
  /** Still to put in this month: kept out of what can be spent each day when holdSavings is on */
  monthLeft: number;
}

export function savingsSummary(savings: Pick<Saving, "id" | "target" | "targetDate" | "monthly">[], cash: Row[], today: string): SavingsSummary {
  let total = 0;
  let goal = 0;
  let saved = 0;
  let left = 0;
  for (const s of savings) {
    const p = savingProgress(s, cash, today);
    total += toMinor(p.saved);
    goal += toMinor(p.perMonth);
    saved += toMinor(p.savedThisMonth);
    left += toMinor(p.monthLeft);
  }
  return { total: fromMinor(total), monthGoal: fromMinor(goal), monthSaved: fromMinor(Math.max(0, saved)), monthLeft: fromMinor(left) };
}

/** What can be spent each day once this month's savings are kept aside. */
export function perDayAfterSavings(cashInHand: number, daysLeft: number, hold: number): number {
  if (daysLeft <= 0) return 0;
  return fromMinor(Math.floor(Math.max(0, toMinor(cashInHand) - toMinor(hold)) / daysLeft));
}

/** Icons offered for a Savings; each comes with its own colour. */
export const SAVING_LOOKS: { icon: string; color: string; label: string }[] = [
  { icon: "piggy-bank", color: "#008a17", label: "Savings" },
  { icon: "umbrella", color: "#0e7490", label: "Emergency" },
  { icon: "plane", color: "#257de0", label: "Travel" },
  { icon: "home", color: "#f47230", label: "Home" },
  { icon: "car", color: "#6a4ce2", label: "Vehicle" },
  { icon: "graduation-cap", color: "#a16207", label: "Education" },
  { icon: "gift", color: "#ee7fac", label: "Gift" },
  { icon: "gem", color: "#be185d", label: "Jewellery" },
  { icon: "smartphone", color: "#64748b", label: "Gadget" },
  { icon: "heart-pulse", color: "#00b894", label: "Health" },
  { icon: "landmark", color: "#f2a600", label: "Investment" },
  { icon: "party", color: "#ec4647", label: "Event" },
];

/** The old "Savings" expense category (from before Savings existed), if it is still there. */
export function oldSavingsCategory<C extends { type: string; name: string }>(categories: C[] | undefined): C | null {
  return (categories ?? []).find((c) => c.type === "NORMAL" && c.name.trim().toLowerCase() === "savings") ?? null;
}

/** One line under a Savings: how it is going. */
export function progressLine(p: SavingProgress, money: (n: number) => string) {
  if (p.reached) return "Target reached";
  if (p.late) return `Target date passed · ${money(p.toGo)} to go`;
  if (p.perMonth > 0) return p.monthLeft > 0 ? `Put in ${money(p.monthLeft)} more this month` : "Done for this month";
  if (p.target) return `${money(p.toGo)} to go`;
  return "No target";
}

/** Months from this month to a target date ("YYYY-MM-DD"), both counted, at least 1. */
export const monthsUntil = (today: string, targetDate: string) => Math.max(1, monthsBetween(monthOf(today), monthOf(targetDate)));

/** Savings milestones, as a share of the target. */
export const SAVING_MILESTONES = [25, 50, 75, 100] as const;
export type SavingMilestone = (typeof SAVING_MILESTONES)[number];

/** The highest milestone that money put in just passed (from `before` to `after` saved), or null. */
export function savingMilestone(before: number, after: number, target: number | null): SavingMilestone | null {
  if (!target || target <= 0 || toMinor(after) <= toMinor(before)) return null;
  const t = toMinor(target);
  let hit: SavingMilestone | null = null;
  for (const m of SAVING_MILESTONES) if (toMinor(before) * 100 < t * m && toMinor(after) * 100 >= t * m) hit = m;
  return hit;
}

/** "50% of Goa trip saved" / "Goa trip: goal reached! 🎉" (title and body, for a notification or a toast). */
export function savingMilestoneText(m: SavingMilestone, name: string, saved: number, target: number, money: (n: number) => string) {
  if (m === 100) return { title: `${name}: goal reached! 🎉`, body: `You've saved ${money(saved)}, your full target. Well done!` };
  return { title: `${m}% of ${name} saved`, body: `${money(saved)} of ${money(target)}. ${money(Math.max(0, target - saved))} to go. Keep it up!` };
}
