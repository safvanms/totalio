/*
 * Plans
 *
 *  Free  – until the account is at least 20 days old AND has 20 expense
 *          entries. Both must be true; then the free plan ends for good.
 *  Paid  – one payment unlocks everything for 1 year from the payment date. When the year is over, the app locks again until the
 *          plan is renewed (renewing opens only once the plan has ended).
 *
 * In the last 3 days before either plan ends, the app shows a reminder.
 */
import { addMonths } from "date-fns";
import { startingPrice, type PlanOffer, type PlanTier } from "./plans";

export const FREE_DAYS = 20;
export const FREE_ENTRIES = 20;
/**
 * Testing switch: set FREE_DAYS and FREE_ENTRIES to 0 and this to true to make
 * the free plan end immediately. While true, the end of the free plan isn't
 * saved on accounts, so switching back gives everyone their normal free plan.
 */
export const TRIAL_TEST_MODE = false;
export const WARN_DAYS = 3;
const DAY = 86_400_000;

export type BillingState =
  /** Billing isn't set up on this site, or a demo/admin view: no limits. */
  | "off"
  | "free"
  | "paid"
  | "locked";

export interface BillingStatus {
  state: BillingState;
  /** Show the "ends soon" reminder */
  endingSoon: boolean;
  /** Free plan: whole days until day 20 (0 once reached) */
  freeDaysLeft: number;
  /** Free plan: entries still to go until 20 (0 once reached) */
  freeEntriesLeft: number;
  /** Entries counted toward the free plan */
  entries: number;
  /** Days since sign-up */
  daysUsed: number;
  /** Paid plan: access ends at (ISO) */
  paidUntil: string | null;
  /** Paid plan: whole days left */
  paidDaysLeft: number;
  /** Locked because a paid year ran out (vs. the free plan ending) */
  expired: boolean;
  /** A payment may be made now: during the free plan (upgrade early), when locked, or in the last days of a paid year */
  canPay: boolean;
  /** The default plan's price (kept for existing callers) */
  price: { amount: number; currency: string; label: string };
  /** Every plan on sale, recommended first */
  plans: PlanOffer[];
  /** The plan the current paid access belongs to (null when not paid) */
  tier: PlanTier | null;
  /** General → Business upgrade on offer now: pay only the difference, for 12 months from today */
  upgrade: { planId: string; amount: number; currency: string; label: string; fullLabel: string } | null;
}

export interface BillingInput {
  createdAt: Date;
  entries: number;
  paidUntil: Date | null;
  trialEndedAt: Date | null;
  now?: Date;
}

export function computeBilling(
  input: BillingInput,
  price: BillingStatus["price"],
  limits: { days: number; entries: number } = { days: FREE_DAYS, entries: FREE_ENTRIES },
  plans: PlanOffer[] = [],
): BillingStatus {
  const now = input.now ?? new Date();
  const daysUsed = Math.max(0, Math.floor((now.getTime() - input.createdAt.getTime()) / DAY));
  const freeDaysLeft = Math.max(0, Math.ceil((input.createdAt.getTime() + limits.days * DAY - now.getTime()) / DAY));
  const freeEntriesLeft = Math.max(0, limits.entries - input.entries);
  const paidLeftMs = input.paidUntil ? input.paidUntil.getTime() - now.getTime() : 0;
  const paidDaysLeft = Math.max(0, Math.ceil(paidLeftMs / DAY));
  const base = { freeDaysLeft, freeEntriesLeft, entries: input.entries, daysUsed, paidUntil: input.paidUntil?.toISOString() ?? null, paidDaysLeft, price, plans, tier: null, upgrade: null };

  if (input.paidUntil && paidLeftMs > 0) {
    const endingSoon = paidDaysLeft <= WARN_DAYS;
    // No plans or prices while a plan runs: renewing opens once it has ended.
    return { ...base, state: "paid", endingSoon, expired: false, canPay: false };
  }
  if (input.paidUntil) return { ...base, state: "locked", endingSoon: false, expired: true, canPay: true };
  if (input.trialEndedAt || (freeDaysLeft === 0 && freeEntriesLeft === 0)) {
    return { ...base, state: "locked", endingSoon: false, expired: false, canPay: true };
  }
  // The free plan ends when both limits are reached; remind when that's at most 3 days / 3 entries away.
  const endingSoon = freeDaysLeft <= WARN_DAYS && freeEntriesLeft <= WARN_DAYS;
  // Paying early is allowed; the year then runs from the payment date.
  return { ...base, state: "free", endingSoon, expired: false, canPay: true };
}

/**
 * The period a payment covers, and the account's new end date.
 *  - Normal payment: from today, or from the end of the current access when renewing early.
 *  - Upgrade to Business: a fresh period from today; the account keeps any later end date it already had.
 */
export function accessPeriod(paidUntil: Date | null, now: Date, months: number, upgrade: boolean) {
  if (upgrade) {
    const end = addMonths(now, months);
    return { start: now, end, paidUntil: paidUntil && paidUntil > end ? paidUntil : end };
  }
  const start = paidUntil && paidUntil > now ? paidUntil : now;
  const end = addMonths(start, months);
  return { start, end, paidUntil: end };
}

/** "₹499" style label. */
export function priceLabel(amountMinor: number, currency: string): string {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: amountMinor % 100 ? 2 : 0 }).format(amountMinor / 100);
}

/** The reminder line for a plan that ends soon. `neutral`: no price or "renew" (store app builds without payments). */
export function endingMessage(s: BillingStatus, neutral = false): string | null {
  if (!s.endingSoon) return null;
  if (s.state === "paid") {
    const ends = s.paidDaysLeft <= 1 ? "Your Totalio plan ends today." : `Your Totalio plan ends in ${s.paidDaysLeft} days.`;
    return neutral ? ends : `${ends} You can renew once it ends; your data stays.`;
  }
  const days = s.freeDaysLeft;
  const entries = s.freeEntriesLeft;
  const d = days === 1 ? "1 day" : `${days} days`;
  const e = entries === 1 ? "1 more entry" : `${entries} more entries`;
  const when = days && entries ? `in ${d} (after ${e})` : days ? `in ${d}` : `after ${e}`;
  if (neutral) return `Your free plan ends ${when}.`;
  return `Your free plan ends ${when}. After that, Totalio is ${s.plans.length ? startingPrice(s.plans) : `${s.price.label} a year`}.`;
}

export interface PaymentRow {
  id: string;
  /** "razorpay" or "admin" (granted from /admin) */
  provider: string;
  orderId: string | null;
  paymentId: string | null;
  /** smallest unit (paise) */
  amount: number;
  currency: string;
  status: string;
  method: string | null;
  /** Plan bought (id and display name, e.g. "General") */
  plan?: string | null;
  planName?: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  paidAt: string | null;
  createdAt: string;
  /** A General → Business upgrade (paid the difference) */
  upgrade?: boolean;
}

/**
 * The free plan in words, for the public pages. It ends only once BOTH limits
 * are reached (see computeBilling), i.e. whichever comes last.
 */
export const FREE_RULE = `Free for ${FREE_DAYS} days and ${FREE_ENTRIES} entries. It ends only when you've used both, whichever comes last.`;
export const FREE_RULE_SHORT = `${FREE_DAYS} days and ${FREE_ENTRIES} entries, whichever comes last`;
