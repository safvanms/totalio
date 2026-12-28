import type { FormulaToken } from "@/lib/formula/tokens";
import type { SourceType } from "@/lib/sources";

export type CategoryType = "NORMAL" | "CALCULATED";

/** Category as returned by the API (dates serialised to ISO strings). */
export interface Category {
  id: string;
  code: string;
  name: string;
  description: string | null;
  color: string;
  icon: string;
  type: CategoryType;
  formula: FormulaToken[] | null;
  createdAt: string;
  updatedAt: string;
  /** All-time entry count (normal categories only) */
  expenseCount: number;
  /** All-time total of own expense entries (normal categories only) */
  total: number;
  /** IDs of calculated categories that reference this one */
  dependentIds: string[];
}

export interface Expense {
  id: string;
  categoryId: string;
  particular: string;
  amount: number;
  /** Calendar date, YYYY-MM-DD */
  expenseDate: string;
  description: string | null;
  notes: string | null;
  /** Where the money came from ("CASH" = cash in hand) */
  sourceType: SourceType;
  bankName: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Lean expense row used for analytics. */
export interface ExpensePoint {
  id: string;
  categoryId: string;
  particular: string;
  amount: number;
  expenseDate: string;
  sourceType?: SourceType;
  bankName?: string | null;
}

export interface DateRange {
  /** inclusive YYYY-MM-DD, or null for unbounded */
  from: string | null;
  to: string | null;
}

export type RangePreset = "prev_month" | "today" | "week" | "month" | "year" | "all" | "custom";

export interface DashboardPreferences {
  defaultRange: RangePreset;
  weekStartsOn: 0 | 1;
  showCalculatedOnDashboard: boolean;
  visibleCharts: {
    /** Top 5 categories + Others, as bars with icons */
    bars: boolean;
    donut: boolean;
    monthly: boolean;
    trend: boolean;
    top: boolean;
    cumulative: boolean;
    /** Day-by-day dots for the last 22 weeks */
    heatmap: boolean;
  };
  /** Keep what is still to be saved this month out of what can be spent each day */
  holdSavings: boolean;
}

export interface Settings {
  currency: string;
  dateFormat: string;
  dashboard: DashboardPreferences;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
  /** Sum of amounts across all filtered rows (not just this page) */
  sum: number;
}

/** Money added to "Cash in hand" for a period (both dates inclusive, YYYY-MM-DD). */
export interface CashEntry {
  id: string;
  title: string;
  amount: number;
  startDate: string;
  endDate: string;
  note: string | null;
  /** Where the money is kept ("CASH" = cash in hand) */
  sourceType: SourceType;
  bankName: string | null;
  /**
   * Set on both halves of a transfer between accounts (same value on each).
   * The half the money leaves has a negative amount; the pair adds up to 0.
   */
  transferId?: string | null;
  /** Money put into (negative) or taken out of (positive) this Savings */
  savingId?: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Money set aside, not spent (e.g. Emergency fund). What is in it comes from
 * its money rows (CashEntry.savingId), so it moves out of an account without
 * ever counting as an expense.
 */
export interface Saving {
  id: string;
  name: string;
  icon: string;
  color: string;
  /** Amount to reach; null = no target */
  target: number | null;
  /** YYYY-MM-DD to reach the target by; null = no date */
  targetDate: string | null;
  /** Put this much in every month; null = worked out from the target and date */
  monthly: number | null;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

/** A monthly spending limit for a category, or overall (categoryId null). */
export interface Budget {
  id: string;
  /** null = overall budget (all spending) */
  categoryId: string | null;
  /** Monthly limit */
  amount: number;
  /** YYYY-MM-DD the budget started (first month is pro-rated from this day) */
  startDate: string;
  /** Warn at this % of the month's budget */
  alertAt: number;
  /** Unused money carries into the next month */
  rollover: boolean;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export type LoanType = "BORROWED" | "LENT";

/** Money borrowed from (you owe) or lent to (they owe you) someone. */
export interface LoanEntry {
  id: string;
  type: LoanType;
  person: string;
  amount: number;
  /** Paid back so far */
  repaid: number;
  /** amount − repaid (never below 0) */
  outstanding: number;
  settled: boolean;
  /** YYYY-MM-DD */
  loanDate: string;
  dueDate: string | null;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

/* EMIs & monthly bills ---------------------------------------------------- */

export type EmiKind = "EMI" | "BILL";

/** One instalment marked paid. */
export interface EmiPayment {
  id: string;
  /** "YYYY-MM" */
  month: string;
  /** YYYY-MM-DD */
  paidOn: string;
  /** The expense recorded for it, if any */
  expenseId: string | null;
  createdAt: string;
}

/** A fixed monthly payment: an EMI (ends after endMonth) or a monthly bill (no end). */
export interface Emi {
  id: string;
  kind: EmiKind;
  name: string;
  amount: number;
  /** First instalment, "YYYY-MM" */
  startMonth: string;
  /** Last instalment, "YYYY-MM"; null for monthly bills */
  endMonth: string | null;
  /** 1–31 (the month's last day when the month is shorter) */
  dueDay: number;
  /** Remind this many days before the due date */
  remindDays: number;
  categoryId: string | null;
  sourceType: "CASH" | "BANK";
  bankName: string | null;
  note: string | null;
  /** Finished early: no more reminders */
  closedAt: string | null;
  payments: EmiPayment[];
  createdAt: string;
  updatedAt: string;
}

/* Credit Book (Totalio Business) ---------------------------- */

/** "IN": they pay you (customers). "OUT": you pay them (suppliers). */
export type PartyBook = "IN" | "OUT";
/** "CREDIT" raises what is owed; "PAYMENT" lowers it. */
export type PartyEntryKind = "CREDIT" | "PAYMENT";

export interface PartyEntry {
  id: string;
  partyId: string;
  kind: PartyEntryKind;
  amount: number;
  /** YYYY-MM-DD */
  date: string;
  note: string | null;
  /** Set when a payment was also added to an account */
  cashEntryId: string | null;
  expenseId: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Credit Book company details (who is sending reminders and invoices). */
export interface BusinessProfile {
  /** Concern, company or shop name */
  name: string;
  /** Who bills: the person whose name goes on invoices */
  biller: string | null;
  /** Shop or company address (required when saving; older details may not have one) */
  address: string | null;
  phone: string | null;
  email: string | null;
  /** Tax invoices: GSTIN, GST state code ("32") and logo (data: URL) */
  gstin?: string | null;
  state?: string | null;
  logo?: string | null;
  /** Tax invoices: the authorized signatory's signature (data: URL), printed above "Authorized Signatory" */
  signature?: string | null;
  /** Tax invoices and bills: fields the person added to the company details ("PAN: …") */
  fields?: { label: string; value: string }[] | null;
}

export interface Party {
  id: string;
  book: PartyBook;
  name: string;
  phone: string | null;
  note: string | null;
  entries: PartyEntry[];
  createdAt: string;
  updatedAt: string;
}
