/*
 * The server's list / total / filter logic, run in the browser for encrypted
 * accounts (the server can't read amounts or names, so it can't sum, search or
 * sort by them). Each function mirrors its server twin so pages behave the same.
 */
import type { Backup } from "@/lib/validation";
import type { Category, DateRange, Expense, ExpensePoint, Paginated, Settings } from "@/lib/types";
import { fromMinor, toMinor } from "@/lib/money";
import { referencedCategoryIds } from "@/lib/formula/tokens";
import type { PlainData } from "./records";

export interface LocalExpenseQuery {
  page?: number;
  pageSize?: number;
  q?: string;
  categoryIds?: string[];
  from?: string | null;
  to?: string | null;
  min?: number | null;
  max?: number | null;
  sort?: "expenseDate" | "amount" | "particular" | "category" | "createdAt";
  order?: "asc" | "desc";
}

const sum = (xs: number[]) => fromMinor(xs.reduce((t, n) => t + toMinor(n), 0));

/** Categories in creation order, with all-time totals, counts and which groups use them. */
export function categoriesWithTotals(data: PlainData): Category[] {
  const totals = new Map<string, number[]>();
  for (const e of data.expenses) {
    const list = totals.get(e.categoryId);
    if (list) list.push(e.amount);
    else totals.set(e.categoryId, [e.amount]);
  }
  const dependents = new Map<string, string[]>();
  for (const c of data.categories) {
    if (c.type !== "CALCULATED") continue;
    for (const ref of new Set(referencedCategoryIds(c.formula))) {
      const list = dependents.get(ref);
      if (list) list.push(c.id);
      else dependents.set(ref, [c.id]);
    }
  }
  return [...data.categories]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((c) => {
      const amounts = c.type === "NORMAL" ? (totals.get(c.id) ?? []) : [];
      return { ...c, total: sum(amounts), expenseCount: amounts.length, dependentIds: dependents.get(c.id) ?? [] };
    });
}

function matches(e: Expense, q: LocalExpenseQuery) {
  if (q.q && !e.particular.toLowerCase().includes(q.q.trim().toLowerCase())) return false;
  if (q.categoryIds?.length && !q.categoryIds.includes(e.categoryId)) return false;
  if (q.from && e.expenseDate < q.from) return false;
  if (q.to && e.expenseDate > q.to) return false;
  if (q.min != null && e.amount < q.min) return false;
  if (q.max != null && e.amount > q.max) return false;
  return true;
}

function sorted(data: PlainData, rows: Expense[], q: LocalExpenseQuery): Expense[] {
  const dir = q.order === "asc" ? 1 : -1;
  const sort = q.sort ?? "expenseDate";
  const names = new Map(data.categories.map((c) => [c.id, c.name.toLowerCase()]));
  const cmp = (a: string | number, b: string | number) => (a < b ? -1 : a > b ? 1 : 0);
  return [...rows].sort((a, b) => {
    let r: number;
    if (sort === "category") {
      r = dir * cmp(names.get(a.categoryId) ?? "", names.get(b.categoryId) ?? "");
      return r || -cmp(a.expenseDate, b.expenseDate);
    }
    const key = (e: Expense) => (sort === "particular" ? e.particular.toLowerCase() : sort === "amount" ? e.amount : e[sort]);
    r = dir * cmp(key(a), key(b));
    return r || -cmp(a.createdAt, b.createdAt);
  });
}

/** Same result shape as GET /api/expenses. */
export function listExpenses(data: PlainData, q: LocalExpenseQuery): Paginated<Expense> {
  if (q.min != null && q.max != null && q.min > q.max) throw new Error("Minimum amount is greater than maximum");
  const pageSize = Math.min(500, Math.max(1, q.pageSize ?? 20));
  const rows = data.expenses.filter((e) => matches(e, q));
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = Math.min(Math.max(1, q.page ?? 1), pageCount);
  return {
    items: sorted(data, rows, q).slice((page - 1) * pageSize, page * pageSize),
    total: rows.length,
    page,
    pageSize,
    pageCount,
    sum: sum(rows.map((e) => e.amount)),
  };
}

/** Every matching row, for exports (same as GET /api/expenses/export). */
export function exportExpenses(data: PlainData, q: LocalExpenseQuery): Expense[] {
  return sorted(data, data.expenses.filter((e) => matches(e, q)), q);
}

/** Same as GET /api/data: lean rows in a date range, oldest first. */
export function expensePoints(data: PlainData, range: DateRange): ExpensePoint[] {
  return data.expenses
    .filter((e) => (!range.from || e.expenseDate >= range.from) && (!range.to || e.expenseDate <= range.to))
    .sort((a, b) => a.expenseDate.localeCompare(b.expenseDate))
    .map((e) => ({
      id: e.id,
      categoryId: e.categoryId,
      particular: e.particular,
      amount: e.amount,
      expenseDate: e.expenseDate,
      sourceType: e.sourceType,
      bankName: e.bankName,
    }));
}

export const sortCash = (data: PlainData) =>
  [...data.cash].sort((a, b) => b.startDate.localeCompare(a.startDate) || b.createdAt.localeCompare(a.createdAt));

/** Open loans first (newest first), settled ones after: as the server orders them. */
export function sortLoans(data: PlainData) {
  const list = [...data.loans].sort((a, b) => b.loanDate.localeCompare(a.loanDate) || b.createdAt.localeCompare(a.createdAt));
  return [...list.filter((l) => !l.settled), ...list.filter((l) => l.settled)];
}

/** The same file GET /api/backup makes, built from the decrypted data. */
export function buildBackup(data: PlainData, settings: Settings): Backup {
  const byDate = <T>(rows: T[], key: (r: T) => string) => [...rows].sort((a, b) => key(a).localeCompare(key(b)));
  return {
    app: "totalio",
    version: 1,
    exportedAt: new Date().toISOString(),
    settings,
    categories: byDate(data.categories, (c) => c.createdAt).map((c) => ({
      id: c.id,
      code: c.code,
      name: c.name,
      description: c.description,
      color: c.color,
      icon: c.icon,
      type: c.type,
      formula: c.formula,
      createdAt: c.createdAt,
    })),
    expenses: byDate(data.expenses, (e) => `${e.expenseDate}|${e.createdAt}`).map((e) => ({
      id: e.id,
      categoryId: e.categoryId,
      particular: e.particular,
      amount: e.amount,
      expenseDate: e.expenseDate,
      description: e.description,
      notes: e.notes,
      sourceType: e.sourceType,
      bankName: e.bankName,
      createdAt: e.createdAt,
    })),
    cash: byDate(data.cash, (c) => `${c.startDate}|${c.createdAt}`).map((c) => ({
      title: c.title,
      amount: c.amount,
      startDate: c.startDate,
      endDate: c.endDate,
      note: c.note,
      sourceType: c.sourceType,
      bankName: c.bankName,
      ...(c.transferId ? { transferId: c.transferId } : {}),
      createdAt: c.createdAt,
    })),
    loans: byDate(data.loans, (l) => `${l.loanDate}|${l.createdAt}`).map((l) => ({
      type: l.type,
      person: l.person,
      amount: l.amount,
      repaid: l.repaid,
      loanDate: l.loanDate,
      dueDate: l.dueDate,
      note: l.note,
      createdAt: l.createdAt,
    })),
  };
}
