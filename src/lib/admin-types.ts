/** Shapes returned by the /api/admin endpoints (dates are ISO strings). */

export interface AdminUserRow {
  id: string;
  email: string;
  name: string;
  suspended: boolean;
  locked: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  activeSessions: number;
  categoryCount: number;
  expenseCount: number;
  totalSpent: number;
  currency: string;
  lastExpenseAt: string | null;
}

export interface AdminSession {
  id: string;
  createdAt: string;
  expiresAt: string;
  userAgent: string | null;
  /** Opened from /admin with "Open their account". */
  viaAdmin: boolean;
}

export interface AdminCategory {
  id: string;
  code: string;
  name: string;
  type: "NORMAL" | "CALCULATED";
  color: string;
  icon: string;
  expenseCount: number;
  total: number;
}

export interface AdminExpense {
  id: string;
  particular: string;
  amount: number;
  expenseDate: string;
  categoryName: string;
}

import type { BillingStatus, PaymentRow } from "./billing";

export interface AdminUserDetail extends AdminUserRow {
  /** Plan status ("off" when payments aren't set up) */
  plan: BillingStatus;
  /** Paid payments and admin-given years, newest first */
  payments: PaymentRow[];
  updatedAt: string;
  failedLogins: number;
  lockedUntil: string | null;
  normalCategories: number;
  calculatedCategories: number;
  firstExpenseAt: string | null;
  spentThisMonth: number;
  dateFormat: string;
  sessions: AdminSession[];
  categories: AdminCategory[];
  recentExpenses: AdminExpense[];
  /** How this person can sign in */
  signIn: { password: boolean; providers: { provider: string; email: string | null }[] };
}

export interface AdminTotals {
  users: number;
  suspended: number;
  locked: number;
  activeLast30: number;
  newLast30: number;
  expenses: number;
}

export type AdminFilter = "all" | "suspended" | "locked" | "active" | "inactive";
export type AdminSort = "newest" | "oldest" | "name" | "lastLogin" | "expenses";

export interface AdminUserList {
  totals: AdminTotals;
  users: AdminUserRow[];
  total: number;
  page: number;
  pageSize: number;
}

/* Activity (audit) log ------------------------------------------------ */

export type AuditArea = "expense" | "cash" | "category" | "settings" | "data" | "auth" | "account" | "admin" | "system";

export interface AdminAuditEntry {
  id: string;
  actor: "user" | "admin" | "system";
  action: string;
  area: AuditArea;
  summary: string;
  /** { before?, after?, changes?: [{ field, from, to }], items?, ... } */
  details: Record<string, unknown> | null;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
}

export interface AdminAuditPage {
  items: AdminAuditEntry[];
  /** Pass back as ?cursor= for the next (older) page */
  nextCursor: string | null;
  /** Rows matching the filters */
  total: number;
}
