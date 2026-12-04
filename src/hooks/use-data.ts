"use client";

import { useSyncExternalStore } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient, type UseQueryResult } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, ApiRequestError, errorMessage, qs } from "@/lib/api-client";
import type { CashInput, CategoryInput, ExpenseInput, LoanInput } from "@/lib/validation";
import type { CashEntry, Category, DateRange, Expense, ExpensePoint, LoanEntry, Paginated, Settings } from "@/lib/types";
import { useUiStore } from "@/stores/ui-store";
import { requireKey, vaultOn } from "@/stores/vault-store";
import { loadPlainData, VAULT_DATA_KEY } from "@/lib/vault/client";
import * as local from "@/lib/vault/local";
import * as sealed from "@/lib/vault/ops";
import { importIntoVault } from "@/lib/vault/import";
import type { PlainData } from "@/lib/vault/records";
import type { Backup } from "@/lib/validation";

/*
 * Encrypted accounts (Totalio Business): the server only holds sealed values,
 * so every query is answered from the decrypted rows in the browser (fetched
 * once and shared), and every write is sealed first (src/lib/vault/ops.ts).
 * Plain accounts use the API exactly as before.
 */
const plainData = (qc: QueryClient) => qc.fetchQuery({ queryKey: VAULT_DATA_KEY, queryFn: loadPlainData, staleTime: 2_000 });
/** After any write: the decrypted copy is out of date (marking it is enough; queries refetch it). */
const staleVault = (qc: QueryClient) => qc.invalidateQueries({ queryKey: VAULT_DATA_KEY, refetchType: "none" });

export const keys = {
  categories: ["categories"] as const,
  category: (id: string) => ["categories", id] as const,
  points: (range: DateRange) => ["points", range.from, range.to] as const,
  expenses: (params: object) => ["expenses", params] as const,
  expense: (id: string) => ["expense", id] as const,
  settings: ["settings"] as const,
  cash: ["cash"] as const,
  loans: ["loans"] as const,
};

/* Queries ------------------------------------------------------------- */

const noop = () => () => {};
/** False only while React is hydrating server HTML; true for every later render (and client navigations). */
function useHydrated() {
  return useSyncExternalStore(noop, () => true, () => false);
}

/**
 * The server never has this data, so while a page is being hydrated report
 * "loading" too. Otherwise data fetched moments earlier (e.g. by a dialog
 * outside the page) would make the first render differ from the server HTML.
 * Right after hydration the real result is used, so cached data still shows
 * instantly when moving between pages.
 */
function hydrationSafe<T>(q: UseQueryResult<T>): UseQueryResult<T> {
  const hydrated = useHydrated();
  if (hydrated) return q;
  return { ...q, data: undefined, isLoading: true, isPending: true, isSuccess: false, status: "pending" } as unknown as UseQueryResult<T>;
}

export function useCategories() {
  const qc = useQueryClient();
  return hydrationSafe(useQuery({
    queryKey: keys.categories,
    queryFn: async () => (vaultOn() ? local.categoriesWithTotals(await plainData(qc)) : api<Category[]>("/api/categories")),
  }));
}

export function useExpensePoints(range: DateRange, opts: { enabled?: boolean } = {}) {
  const qc = useQueryClient();
  return hydrationSafe(useQuery({
    queryKey: keys.points(range),
    queryFn: async () =>
      vaultOn() ? local.expensePoints(await plainData(qc), range) : api<ExpensePoint[]>(`/api/data${qs({ from: range.from, to: range.to })}`),
    placeholderData: keepPreviousData,
    enabled: opts.enabled ?? true,
  }));
}

export interface ExpenseQuery {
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

export function expenseQueryString(q: ExpenseQuery) {
  return qs({
    page: q.page,
    pageSize: q.pageSize,
    q: q.q,
    categoryIds: q.categoryIds,
    from: q.from,
    to: q.to,
    min: q.min ?? undefined,
    max: q.max ?? undefined,
    sort: q.sort,
    order: q.order,
  });
}

export function useExpenses(q: ExpenseQuery) {
  const qc = useQueryClient();
  return hydrationSafe(useQuery({
    queryKey: keys.expenses(q),
    queryFn: async () => (vaultOn() ? local.listExpenses(await plainData(qc), q) : api<Paginated<Expense>>(`/api/expenses${expenseQueryString(q)}`)),
    placeholderData: keepPreviousData,
  }));
}

export function useExpense(id: string | null) {
  const qc = useQueryClient();
  return hydrationSafe(useQuery({
    queryKey: keys.expense(id ?? ""),
    queryFn: async () => {
      if (!vaultOn()) return api<Expense>(`/api/expenses/${id}`);
      const e = (await plainData(qc)).expenses.find((x) => x.id === id);
      if (!e) throw new ApiRequestError(404, "Expense not found");
      return e;
    },
    enabled: !!id,
  }));
}

export function useSettingsQuery() {
  return hydrationSafe(useQuery({ queryKey: keys.settings, queryFn: () => api<Settings>("/api/settings"), staleTime: 5 * 60_000 }));
}

/* Mutations ----------------------------------------------------------- */

/** Anything that changes expenses or categories invalidates every derived view. */
function useInvalidateAll() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      staleVault(qc),
      qc.invalidateQueries({ queryKey: ["categories"] }),
      qc.invalidateQueries({ queryKey: ["points"] }),
      qc.invalidateQueries({ queryKey: ["expenses"] }),
      qc.invalidateQueries({ queryKey: ["expense"] }),
      // New entries count toward the free plan.
      qc.invalidateQueries({ queryKey: ["billing"] }),
    ]);
}

export function useCreateCategory() {
  const invalidate = useInvalidateAll();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CategoryInput) =>
      vaultOn() ? sealed.createCategory(await plainData(qc), input) : api<Category>("/api/categories", { method: "POST", json: input }),
    onSuccess: (c) => {
      toast.success(`Category "${c.name}" created`);
      return invalidate();
    },
  });
}

export function useUpdateCategory() {
  const invalidate = useInvalidateAll();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id: string; input: Partial<CategoryInput> }) =>
      vaultOn() ? sealed.updateCategory(await plainData(qc), id, input) : api<Category>(`/api/categories/${id}`, { method: "PATCH", json: input }),
    onSuccess: (c) => {
      toast.success(`Category "${c.name}" saved`);
      return invalidate();
    },
  });
}

export function useDeleteCategory() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (c: Pick<Category, "id" | "name">) => api(`/api/categories/${c.id}`, { method: "DELETE" }).then(() => c),
    onSuccess: (c) => {
      toast.success(`Category "${c.name}" deleted`);
      return invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}

export function useCreateExpenses() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (rows: ExpenseInput[]) =>
      vaultOn() ? sealed.createExpenses(rows) : api<Expense[]>("/api/expenses", { method: "POST", json: rows.length === 1 ? rows[0] : { expenses: rows } }),
    onSuccess: (rows) => {
      toast.success(rows.length === 1 ? `Added "${rows[0].particular}"` : `Added ${rows.length} expenses`);
      return invalidate();
    },
  });
}

export function useUpdateExpense() {
  const invalidate = useInvalidateAll();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id: string; input: Partial<ExpenseInput> }) =>
      vaultOn() ? sealed.updateExpense(await plainData(qc), id, input) : api<Expense>(`/api/expenses/${id}`, { method: "PATCH", json: input }),
    onSuccess: () => {
      toast.success("Expense updated");
      return invalidate();
    },
  });
}

export function useDeleteExpenses() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (ids: string[]) => api<{ deleted: number }>("/api/expenses", { method: "DELETE", json: { ids } }),
    onSuccess: ({ deleted }) => {
      toast.success(deleted === 1 ? "Expense deleted" : `${deleted} expenses deleted`);
      return invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}

export function useSaveSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (s: Settings) => api<Settings>("/api/settings", { method: "PUT", json: s }),
    onSuccess: (s) => {
      qc.setQueryData(keys.settings, s);
      // A new default date range applies straight away on every page.
      useUiStore.getState().resetRanges();
      toast.success("Settings saved");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}

type DataActionResult = {
  mode?: "replace" | "merge";
  categories?: number;
  expenses?: number;
  settings?: boolean;
  categoriesCreated?: number;
  categoriesMatched?: number;
  expensesSkipped?: number;
  /** rows dated before the kept 13 months, not imported */
  olderLeftOut?: number;
};

/** Import / sample / clear on an encrypted account (the file is matched and sealed in the browser). */
async function sealedDataAction(qc: QueryClient, body: { action: "restore" | "merge"; backup: unknown } | { action: "sample" } | { action: "clear" }): Promise<DataActionResult> {
  if (body.action === "clear") return api("/api/backup", { method: "POST", json: body });
  if (body.action === "sample") throw new Error("Sample data isn't available on end-to-end encrypted accounts.");
  return importIntoVault(requireKey(), body.backup as Backup, body.action === "restore" ? "replace" : "merge", await plainData(qc));
}

export function useDataAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { action: "restore" | "merge"; backup: unknown } | { action: "sample" } | { action: "clear" }) =>
      vaultOn() ? sealedDataAction(qc, body) : api<{
        mode?: "replace" | "merge";
        categories?: number;
        expenses?: number;
        settings?: boolean;
        categoriesCreated?: number;
        categoriesMatched?: number;
        expensesSkipped?: number;
        /** rows dated before the kept 13 months, not imported */
        olderLeftOut?: number;
      }>("/api/backup", { method: "POST", json: body }),
    onSuccess: () => qc.invalidateQueries(),
    onError: (e) => toast.error(errorMessage(e)),
  });
}

/* Borrowing & lending ------------------------------------------------- */

export function useLoans() {
  const qc = useQueryClient();
  return hydrationSafe(useQuery({
    queryKey: keys.loans,
    queryFn: async () => (vaultOn() ? local.sortLoans(await plainData(qc)) : api<LoanEntry[]>("/api/loans")),
  }));
}

export function useSaveLoan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: LoanInput & { id?: string }) =>
      vaultOn()
        ? sealed.saveLoan({ id, ...input })
        : id
          ? api<LoanEntry>(`/api/loans/${id}`, { method: "PATCH", json: input })
          : api<LoanEntry>("/api/loans", { method: "POST", json: input }),
    onSuccess: () => Promise.all([staleVault(qc), qc.invalidateQueries({ queryKey: keys.loans })]),
  });
}

export function useDeleteLoan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/loans/${id}`, { method: "DELETE" }),
    onSuccess: () => Promise.all([staleVault(qc), qc.invalidateQueries({ queryKey: keys.loans })]),
    onError: (e) => toast.error(errorMessage(e)),
  });
}

/* Cash in hand ------------------------------------------------------- */

export function useCash() {
  const qc = useQueryClient();
  return hydrationSafe(useQuery({
    queryKey: keys.cash,
    queryFn: async () => (vaultOn() ? local.sortCash(await plainData(qc)) : api<CashEntry[]>("/api/cash")),
  }));
}

export function useSaveCash() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: CashInput & { id?: string }) =>
      vaultOn()
        ? sealed.saveCash({ id, ...input })
        : id
          ? api<CashEntry>(`/api/cash/${id}`, { method: "PATCH", json: input })
          : api<CashEntry>("/api/cash", { method: "POST", json: input }),
    onSuccess: () => Promise.all([staleVault(qc), qc.invalidateQueries({ queryKey: keys.cash }), qc.invalidateQueries({ queryKey: ["points"] })]),
  });
}

export function useDeleteCash() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/cash/${id}`, { method: "DELETE" }),
    onSuccess: () => Promise.all([staleVault(qc), qc.invalidateQueries({ queryKey: keys.cash })]),
    onError: (e) => toast.error(errorMessage(e)),
  });
}

/* Exports ------------------------------------------------------------- */

/** Everything, as a re-importable backup. Encrypted accounts build it from the decrypted data. */
export async function fetchBackup(): Promise<Backup> {
  if (!vaultOn()) return api<Backup>("/api/backup");
  const [data, settings] = await Promise.all([loadPlainData(), api<Settings>("/api/settings")]);
  return local.buildBackup(data, settings);
}

/** Every expense matching the filters (no pages), for CSV/Excel/PDF exports. */
export async function fetchExpenseRows(q: ExpenseQuery): Promise<Expense[]> {
  if (!vaultOn()) return api<Expense[]>(`/api/expenses/export${expenseQueryString(q)}`);
  return local.exportExpenses(await loadPlainData(), q);
}

export type { PlainData };
