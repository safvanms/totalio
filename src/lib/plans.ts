/*
 * Paid plans
 *
 * Every paid plan Totalio sells is listed here. Pages (landing, pricing,
 * paywall, settings, policies) and the payment flow all read this list, so
 * adding a plan is one entry here (plus an optional price override in the
 * environment). Prices are in rupees; the environment can override each one:
 *
 *   yearly    → BILLING_PRICE_INR (kept for existing deployments)
 *   any other → PLAN_<ID>_INR, e.g. PLAN_MONTHLY_INR=29
 *
 * A plan with `active: false` is not offered any more, but payments already
 * made for it keep working.
 */

export interface PlanDef {
  /** Stable id stored on payments. Never change it once used. */
  id: string;
  name: string;
  /** Short line under the name */
  tagline: string;
  /** Access bought by one payment */
  months: number;
  /** Default price in rupees */
  inr: number;
  /** What's included (shown on the pricing page) */
  features: string[];
  /** Shown first and styled as the recommended plan */
  highlight?: boolean;
  /** Small label, e.g. "Best value" */
  badge?: string;
  active: boolean;
}

/** Shared by every plan today. */
export const CORE_FEATURES = [
  "Unlimited expenses and categories",
  "Cash in hand and bank balances",
  "Borrowing & lending tracker",
  "Calculated categories with formulas",
  "Dashboards, charts and reports",
  "Export to CSV, Excel or JSON at any time",
  "13 months of history",
  "Use it on your phone, tablet and computer",
];

export const PLAN_DEFS: PlanDef[] = [
  {
    id: "yearly",
    name: "Yearly",
    tagline: "Everything included",
    months: 12,
    inr: 199,
    features: CORE_FEATURES,
    highlight: true,
    active: true,
  },
  // Future plans go here, for example:
  // { id: "monthly", name: "Monthly", tagline: "Pay as you go", months: 1, inr: 29, features: CORE_FEATURES, active: true },
];

export const DEFAULT_PLAN_ID = "yearly";

/** A plan with its resolved price, as sent to the browser. */
export interface PlanOffer {
  id: string;
  name: string;
  tagline: string;
  months: number;
  features: string[];
  highlight: boolean;
  badge: string | null;
  /** smallest unit (paise) */
  amount: number;
  currency: string;
  /** "₹199" */
  label: string;
  /** "year", "month", "6 months" */
  period: string;
  /** "₹199 / year" */
  perPeriod: string;
}

export function periodLabel(months: number): string {
  if (months === 12) return "year";
  if (months === 1) return "month";
  if (months % 12 === 0) return `${months / 12} years`;
  return `${months} months`;
}

/** "1 year", "6 months" */
export function durationLabel(months: number): string {
  const p = periodLabel(months);
  return /^\d/.test(p) ? p : `1 ${p}`;
}

/** "a year", "a month", "for 6 months" */
export function perPhrase(months: number): string {
  const p = periodLabel(months);
  return /^\d/.test(p) ? `for ${p}` : `a ${p}`;
}

/** "₹199 a year" for one plan, "from ₹29 a month" for several. */
export function startingPrice(plans: PlanOffer[]): string {
  if (!plans.length) return "";
  const cheapest = [...plans].sort((a, b) => a.amount - b.amount)[0];
  return `${plans.length > 1 ? "from " : ""}${cheapest.label} ${perPhrase(cheapest.months)}`;
}
