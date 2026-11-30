/*
 * Plans
 *
 *  Free  – until the account is at least 20 days old AND has 20 expense
 *          entries. Both must be true; then the free plan ends for good.
 *  Paid  – one payment unlocks everything for 1 year from the payment date
 *          (renewing early adds the year after the current one, so no days
 *          are lost). When the year is over, the app locks again.
 *
 * In the last 3 days before either plan ends, the app shows a reminder.
 */
// TESTING: the free plan ends immediately (payment needed right after sign-up).
// To restore the real free plan, set both back to 20 and TRIAL_TEST_MODE to false.
// export const FREE_DAYS = 20;
// export const FREE_ENTRIES = 20;
export const FREE_DAYS = 0;
export const FREE_ENTRIES = 0;
/** While true, the free plan ending isn't saved on accounts, so switching back to 20/20 gives everyone their normal free plan again. */
export const TRIAL_TEST_MODE = true;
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
  /** A payment may be made now (locked, or within the last days of a paid year) */
  canPay: boolean;
  price: { amount: number; currency: string; label: string };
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
): BillingStatus {
  const now = input.now ?? new Date();
  const daysUsed = Math.max(0, Math.floor((now.getTime() - input.createdAt.getTime()) / DAY));
  const freeDaysLeft = Math.max(0, Math.ceil((input.createdAt.getTime() + limits.days * DAY - now.getTime()) / DAY));
  const freeEntriesLeft = Math.max(0, limits.entries - input.entries);
  const paidLeftMs = input.paidUntil ? input.paidUntil.getTime() - now.getTime() : 0;
  const paidDaysLeft = Math.max(0, Math.ceil(paidLeftMs / DAY));
  const base = { freeDaysLeft, freeEntriesLeft, entries: input.entries, daysUsed, paidUntil: input.paidUntil?.toISOString() ?? null, paidDaysLeft, price };

  if (input.paidUntil && paidLeftMs > 0) {
    const endingSoon = paidDaysLeft <= WARN_DAYS;
    return { ...base, state: "paid", endingSoon, expired: false, canPay: endingSoon };
  }
  if (input.paidUntil) return { ...base, state: "locked", endingSoon: false, expired: true, canPay: true };
  if (input.trialEndedAt || (freeDaysLeft === 0 && freeEntriesLeft === 0)) {
    return { ...base, state: "locked", endingSoon: false, expired: false, canPay: true };
  }
  // The free plan ends when both limits are reached; remind when that's at most 3 days / 3 entries away.
  const endingSoon = freeDaysLeft <= WARN_DAYS && freeEntriesLeft <= WARN_DAYS;
  return { ...base, state: "free", endingSoon, expired: false, canPay: false };
}

/** "₹499" style label. */
export function priceLabel(amountMinor: number, currency: string): string {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: amountMinor % 100 ? 2 : 0 }).format(amountMinor / 100);
}

/** The reminder line for a plan that ends soon. */
export function endingMessage(s: BillingStatus): string | null {
  if (!s.endingSoon) return null;
  if (s.state === "paid") {
    return s.paidDaysLeft <= 1
      ? "Your Totalio plan ends today. Renew to keep using everything."
      : `Your Totalio plan ends in ${s.paidDaysLeft} days. Renew to keep using everything.`;
  }
  const days = s.freeDaysLeft;
  const entries = s.freeEntriesLeft;
  const d = days === 1 ? "1 day" : `${days} days`;
  const e = entries === 1 ? "1 more entry" : `${entries} more entries`;
  const when = days && entries ? `in ${d} (after ${e})` : days ? `in ${d}` : `after ${e}`;
  return `Your free plan ends ${when}. After that, Totalio is ${s.price.label} a year.`;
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
  periodStart: string | null;
  periodEnd: string | null;
  paidAt: string | null;
  createdAt: string;
}
