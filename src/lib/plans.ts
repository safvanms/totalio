/*
 * Paid plans
 *
 * Every paid plan Totalio sells is listed here. Pages (landing, pricing,
 * paywall, settings, policies) and the payment flow all read this list, so
 * adding a plan is one entry here (plus an optional price override in the
 * environment). Prices are in rupees.
 *
 * Each plan has two prices: `firstInr` for a person's first subscription (they
 * have never paid before), and `inr` for every payment after that (renewals, and
 * coming back after a plan ended). The environment can override each one:
 *
 *   first price → BILLING_PRICE_INR for yearly (kept for existing deployments),
 *                 PLAN_<ID>_INR for any other, e.g. PLAN_BUSINESS_INR=499
 *   later price → PLAN_<ID>_RENEWAL_INR, e.g. PLAN_YEARLY_RENEWAL_INR=499
 *
 * A plan with `active: false` is not offered any more, but payments already
 * made for it keep working.
 */

/** "general" = Totalio (₹199 first year, then ₹499), "business" = Totalio Business (₹499, then ₹999; end-to-end encrypted). */
export type PlanTier = "general" | "business";

export interface PlanDef {
  /** Stable id stored on payments. Never change it once used. */
  id: string;
  tier: PlanTier;
  name: string;
  /** Short line under the name */
  tagline: string;
  /** Access bought by one payment */
  months: number;
  /** Price in rupees for every payment after the first subscription */
  inr: number;
  /** Price in rupees for a person's first subscription */
  firstInr: number;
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
  "Grouped categories with formulas",
  "Dashboards, charts and reports",
  "Export to CSV, Excel or JSON at any time",
  "13 months of history",
  "Use it on your phone, tablet and computer",
];

/** Totalio Business: everything above, end-to-end encrypted, plus the business tools. */
export const BUSINESS_FEATURES = [
  "Everything in General",
  "End-to-end encryption: even Totalio can't see your data",
  "Personal & business finance tracking",
  "Staff & payroll management",
  "Invoice & billing management",
  "Customer & supplier management",
  "Income & expense tracking",
  "Profit & loss and cash flow",
  "Financial reports & analytics, with chart PDFs",
];

export const BUSINESS_PLAN_ID = "business";
export const GENERAL_PLAN_ID = "yearly";

export const PLAN_DEFS: PlanDef[] = [
  {
    id: "yearly", // stored on payments since before plans had names; shown as "General"
    tier: "general",
    name: "General",
    tagline: "Personal finance, everything included",
    months: 12,
    firstInr: 199,
    inr: 499,
    features: CORE_FEATURES,
    highlight: true,
    active: true,
  },
  {
    id: "business",
    tier: "business",
    name: "Business",
    tagline: "For entrepreneurs and businesses",
    months: 12,
    firstInr: 499,
    inr: 999,
    features: BUSINESS_FEATURES,
    badge: "Encrypted",
    // Also needs BUSINESS_PLAN_ENABLED=1 on the server to be on sale (see plans() in server/billing.ts).
    active: true,
  },
  // Future plans go here, for example:
  // { id: "monthly", name: "Monthly", tagline: "Pay as you go", months: 1, firstInr: 29, inr: 29, features: CORE_FEATURES, active: true },
];

export const DEFAULT_PLAN_ID = "yearly";

/** A plan with its resolved price, as sent to the browser. */
export interface PlanOffer {
  id: string;
  tier: PlanTier;
  name: string;
  tagline: string;
  months: number;
  features: string[];
  highlight: boolean;
  badge: string | null;
  /** What this person pays now, in the smallest unit (paise) */
  amount: number;
  currency: string;
  /** "₹199" */
  label: string;
  /** `amount` is the first-subscription price (the person has never paid) */
  first: boolean;
  /** The price of every payment after the first subscription (paise), and its label */
  laterAmount: number;
  laterLabel: string;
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

/**
 * "₹199 a year" for one plan, "from ₹29 a month" for several. Shows the price the person
 * pays now (the first-subscription price, or the later price once they've paid).
 */
export function startingPrice(plans: PlanOffer[]): string {
  if (!plans.length) return "";
  const cheapest = [...plans].sort((a, b) => a.amount - b.amount)[0];
  return `${plans.length > 1 ? "from " : ""}${cheapest.label} ${perPhrase(cheapest.months)}`;
}
