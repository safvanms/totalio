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
