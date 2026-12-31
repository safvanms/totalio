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
  /** subscribed = paid and active · limit = free plan used up, never paid · expired = paid year ran out · free = still on the free plan */
  planState: AdminPlanState;
  paidUntil: string | null;
  /** Latest sign-in or change made in the app */
  lastActiveAt: string | null;
  /** Different days with changes (expenses, money, categories…) in the last 14 days */
  activeDays14: number;
  /** Paid in total (smallest unit, Razorpay only) */
  paidTotal: number;
  /** Current access is Totalio Business */
  business: boolean;
  /** Data is end-to-end encrypted: names and amounts are unreadable here (totals are 0) */
  encrypted: boolean;
  /** Signed up with email and hasn't confirmed it yet */
  emailPending: boolean;
}

export type AdminPlanState = "subscribed" | "limit" | "expired" | "free";

export interface AdminSession {
  id: string;
  createdAt: string;
  expiresAt: string;
  userAgent: string | null;
  /** Opened from /admin with "Open their account". */
  viaAdmin: boolean;
  /** password | signup | google | apple | reset | demo | admin; null = signed in before this was recorded */
  method: string | null;
  /** IP address at sign-in (null before this was recorded) */
  ip: string | null;
  place: AdminPlace;
}

/** Approximate place from the IP lookup: ISO country code, region code, city. All null when unknown. */
export interface AdminPlace {
  country: string | null;
  region: string | null;
  city: string | null;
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
  signIn: { password: boolean; providers: { provider: string; email: string | null; linkedAt: string }[] };
  /** Where the latest real sign-in came from (not the admin opening the account) */
  lastLogin: { ip: string | null; place: AdminPlace };
  /** Money (cash/bank) entries and borrow/lend entries: counts only */
  cashCount: number;
  loanCount: number;
  /** Expense entries ever added (deleting doesn't lower it) */
  expensesAdded: number;
  /** When the free plan ran out (null = not yet) */
  trialEndedAt: string | null;
  /** End-to-end encryption (Totalio Business): when it was turned on, and whether existing data finished encrypting */
  encryption: { since: string; done: boolean } | null;
}

export interface AdminTotals {
  users: number;
  suspended: number;
  locked: number;
  activeLast30: number;
  newLast30: number;
  newLast7: number;
  expenses: number;
  subscribed: number;
  /** Subscribed on the General plan */
  general: number;
  /** Subscribed on the Business plan */
  business: number;
  limit: number;
  expired: number;
  free: number;
  frequent: number;
  sleeping: number;
  dormant: number;
  earnings: {
    /** smallest unit (paise) */
    total: number;
    thisMonth: number;
    payments: number;
    payingUsers: number;
    currency: string;
  };
}

export type AdminFilter =
  | "all"
  | "suspended"
  | "locked"
  | "active"
  | "inactive"
  | "subscribed"
  | "general"
  | "business"
  | "limit"
  | "expired"
  | "free"
  | "frequent"
  | "sleeping"
  | "dormant"
  | "new";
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

/* Activity (Users page) ------------------------------------------------------ */

/** How someone signs in, as shown to the admin. Sign-ups and reset links count as Password. */
export type AdminSignInMethod = "password" | "google" | "apple";

/** One user's latest sign-in (newest first). */
export interface AdminSignInRow {
  id: string;
  name: string;
  email: string;
  lastSignInAt: string;
  /** Sign-ins recorded in the log (kept for 13 months), at least 1 */
  signIns: number;
  /** null = signed in before the method was recorded */
  method: AdminSignInMethod | null;
  ip: string | null;
  place: AdminPlace;
  userAgent: string | null;
  /** Latest "Sign out" by the user themselves (not session expiry) */
  lastLogoutAt: string | null;
  /** Has a session that hasn't expired */
  signedIn: boolean;
  /** Sessions that haven't expired (one per device/browser) */
  liveSessions: number;
}

export interface AdminSignInList {
  rows: AdminSignInRow[];
  total: number;
  page: number;
  pageSize: number;
}

/** A user's most recent entry: one row per user, newest first. */
export interface AdminRecentEntryRow {
  userId: string;
  name: string;
  email: string;
  /** Latest sign-in or change made in the app */
  lastActiveAt: string | null;
  /** Entries added in the last 7 days */
  weekCount: number;
  entry: {
    id: string;
    addedAt: string;
    /** The entry's own date (YYYY-MM-DD) */
    date: string;
    /** Null when the account is end-to-end encrypted */
    particular: string | null;
    amount: number | null;
    category: string | null;
    currency: string;
    encrypted: boolean;
  };
}

/** An account that was deleted (by the person themselves or by the admin), newest first. */
export interface AdminDeletedRow {
  id: string;
  name: string;
  email: string;
  deletedBy: "user" | "admin";
  deletedAt: string;
  signedUpAt: string;
  lastLoginAt: string | null;
  method: AdminSignInMethod | null;
  expensesAdded: number;
  everPaid: boolean;
  place: AdminPlace;
}

export interface AdminDeletedList {
  rows: AdminDeletedRow[];
  total: number;
  /** Deleted in the last 30 days */
  last30: number;
  page: number;
  pageSize: number;
}

/* Complete logs (Admin → Site) ----------------------------------------------- */

/** One activity-log row from any account, with whose account it was. */
export interface AdminSiteLogEntry extends AdminAuditEntry {
  userId: string;
  userName: string;
  userEmail: string;
  /** Their currency, for amounts in the details */
  currency: string;
}

export interface AdminSiteLogPage {
  items: AdminSiteLogEntry[];
  nextCursor: string | null;
  total: number;
  /** The oldest moment the complete logs reach (the latest 3 months) */
  oldest: string;
}
