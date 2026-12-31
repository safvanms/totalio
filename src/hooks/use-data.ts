"use client";

import { useSyncExternalStore } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient, type UseQueryResult } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, ApiRequestError, errorMessage, qs } from "@/lib/api-client";
import type { BankChangeInput, BusinessProfileInput, BudgetInput, CashInput, CashTransferInput, CategoryInput, EmiInput, EmiPayInput, ExpenseInput, LoanInput, PartyEntryInput, PartyInput, SavingInput, SavingMoveInput } from "@/lib/validation";
import type { Budget, BusinessProfile, CashEntry, Category, DateRange, Emi, Expense, ExpensePoint, LoanEntry, Paginated, Party, Saving, Settings } from "@/lib/types";
import { useUiStore } from "@/stores/ui-store";
import { requireKey, vaultOn } from "@/stores/vault-store";
import { loadPlainData, VAULT_DATA_KEY } from "@/lib/vault/client";
import * as local from "@/lib/vault/local";
import * as sealed from "@/lib/vault/ops";
import { importIntoVault } from "@/lib/vault/import";
import { relayAfterExpenses, relayAfterSavingMove } from "@/lib/vault/alert-relay";
import type { PlainData } from "@/lib/vault/records";
import type { Backup } from "@/lib/validation";
import type { TaxInvoice, TaxInvoiceInput } from "@/lib/tax-invoice";

/*
 * Encrypted accounts (Totalio Business): the server only holds sealed values,
 * so every query is answered from the decrypted rows in the browser (fetched
 * once and shared), and every write is sealed first (src/lib/vault/ops.ts).
 * Plain accounts use the API exactly as before.
 */
const plainData = (qc: QueryClient) => qc.fetchQuery({ queryKey: VAULT_DATA_KEY, queryFn: loadPlainData, staleTime: 2_000 });
/* Instant updates ------------------------------------------------------
 * The cached lists are patched right away so totals, charts and tables change
 * the moment a save finishes; the background refresh then confirms them. */

const toPoint = (e: Expense): ExpensePoint => ({
  id: e.id,
  categoryId: e.categoryId,
  particular: e.particular,
  amount: e.amount,
  expenseDate: e.expenseDate,
  sourceType: e.sourceType,
  bankName: e.bankName,
});
const inRangeKey = (key: readonly unknown[], date: string) => {
  const [, from, to] = key as [string, string | null, string | null];
  return (!from || date >= from) && (!to || date <= to);
};
const cents = (n: number) => Math.round(n * 100);

/** Add or replace a saved category in the cached list (totals stay as they were until the refresh). */
function patchCategory(qc: QueryClient, saved: Category) {
  qc.setQueryData<Category[]>(keys.categories, (list) => {
    if (!list) return list;
    const old = list.find((c) => c.id === saved.id);
    if (!old) return [...list, saved];
    return list.map((c) => (c.id === saved.id ? { ...saved, total: old.total, expenseCount: old.expenseCount, dependentIds: old.dependentIds } : c));
  });
}

/** Put saved expenses into every cached range they belong to (replacing older copies). */
function patchPoints(qc: QueryClient, saved: Expense[]) {
  const ids = new Set(saved.map((e) => e.id));
  for (const [key, list] of qc.getQueriesData<ExpensePoint[]>({ queryKey: ["points"] })) {
    if (!list) continue;
    const next = list.filter((p) => !ids.has(p.id));
    for (const e of saved) if (inRangeKey(key, e.expenseDate)) next.push(toPoint(e));
    next.sort((a, b) => a.expenseDate.localeCompare(b.expenseDate));
    qc.setQueryData(key, next);
  }
  for (const e of saved) {
    if (qc.getQueryData([ "expense", e.id ])) qc.setQueryData(["expense", e.id], e);
    // Rows already shown in a table are updated in place.
    qc.setQueriesData<Paginated<Expense>>({ queryKey: ["expenses"] }, (page) =>
      page && page.items.some((x) => x.id === e.id)
        ? {
            ...page,
            items: page.items.map((x) => (x.id === e.id ? e : x)),
            sum: (cents(page.sum) - cents(page.items.find((x) => x.id === e.id)!.amount) + cents(e.amount)) / 100,
          }
        : page,
    );
  }
}

/** Take deleted expenses out of every cached list; returns what to put back if the delete fails. */
async function removeExpenses(qc: QueryClient, ids: string[]) {
  const gone = new Set(ids);
  await Promise.all([qc.cancelQueries({ queryKey: ["points"] }), qc.cancelQueries({ queryKey: ["expenses"] })]);
  const before = [...qc.getQueriesData({ queryKey: ["points"] }), ...qc.getQueriesData({ queryKey: ["expenses"] })];
  qc.setQueriesData<ExpensePoint[]>({ queryKey: ["points"] }, (list) => list?.filter((p) => !gone.has(p.id)));
  qc.setQueriesData<Paginated<Expense>>({ queryKey: ["expenses"] }, (page) => {
    if (!page) return page;
    const removed = page.items.filter((x) => gone.has(x.id));
    if (!removed.length) return page;
    return {
      ...page,
      items: page.items.filter((x) => !gone.has(x.id)),
      total: Math.max(0, page.total - removed.length),
      sum: (cents(page.sum) - removed.reduce((t, x) => t + cents(x.amount), 0)) / 100,
    };
  });
  return () => before.forEach(([key, data]) => qc.setQueryData(key, data));
}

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
  budgets: ["budgets"] as const,
  emis: ["emis"] as const,
  parties: ["parties"] as const,
  businessProfile: ["business-profile"] as const,
  savings: ["savings"] as const,
  invoices: ["invoices"] as const,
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
      // A deleted category takes its budget with it.
      qc.invalidateQueries({ queryKey: ["budgets"] }),
      qc.invalidateQueries({ queryKey: ["points"] }),
      qc.invalidateQueries({ queryKey: ["expenses"] }),
      qc.invalidateQueries({ queryKey: ["expense"] }),
      // New entries count toward the free plan.
      qc.invalidateQueries({ queryKey: ["billing"] }),
      // EMI payments and book entries link to expenses and money entries.
      qc.invalidateQueries({ queryKey: ["emis"] }),
      qc.invalidateQueries({ queryKey: ["parties"] }),
      qc.invalidateQueries({ queryKey: ["cash"] }),
    ]);
}

/**
 * After adding, editing or deleting expenses: reload only what those change, instead of every
 * view (each reload is a request, and each request costs database work).
 *  - The expense lists and charts are already updated on screen (patchPoints / removeExpenses):
 *    they're only marked out of date, so they reload the next time they're opened.
 *  - Category totals, the expense table and the cash position are reloaded.
 *  - Budgets hold no spending (it's worked out on screen), so they aren't touched.
 *  - The plan only counts entries on the free plan: reloaded only then.
 *  - EMI payments and book entries can link to an existing expense: reloaded after edits and deletes.
 */
function useInvalidateAfterExpenses() {
  const qc = useQueryClient();
  return (kind: "create" | "update" | "delete") => {
    const plan = qc.getQueryData<{ billing?: { state?: string } }>(["billing"])?.billing?.state;
    const linked = kind === "create" ? "none" : "active";
    return Promise.all([
      staleVault(qc),
      qc.invalidateQueries({ queryKey: ["categories"] }),
      qc.invalidateQueries({ queryKey: ["points"], refetchType: "none" }),
      qc.invalidateQueries({ queryKey: ["expenses"] }),
      qc.invalidateQueries({ queryKey: ["expense"], refetchType: "none" }),
      qc.invalidateQueries({ queryKey: ["billing"], refetchType: plan === "paid" || plan === "off" ? "none" : "active" }),
      qc.invalidateQueries({ queryKey: ["emis"], refetchType: linked }),
      qc.invalidateQueries({ queryKey: ["parties"], refetchType: linked }),
      qc.invalidateQueries({ queryKey: ["cash"] }),
    ]);
  };
}

export function useCreateCategory() {
  const invalidate = useInvalidateAll();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CategoryInput) =>
      vaultOn() ? sealed.createCategory(await plainData(qc), input) : api<Category>("/api/categories", { method: "POST", json: input }),
    onSuccess: (c) => {
      patchCategory(qc, c);
      toast.success(`Category "${c.name}" created`);
      void invalidate(); // refresh in the background: the dialog closes right away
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
      patchCategory(qc, c);
      toast.success(`Category "${c.name}" saved`);
      void invalidate(); // refresh in the background: the dialog closes right away
    },
  });
}

export function useDeleteCategory() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (c: Pick<Category, "id" | "name">) => api(`/api/categories/${c.id}`, { method: "DELETE" }).then(() => c),
    onSuccess: (c) => {
      toast.success(`Category "${c.name}" deleted`);
      void invalidate(); // refresh in the background: the dialog closes right away
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}

export function useCreateExpenses() {
  const invalidate = useInvalidateAfterExpenses();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (rows: ExpenseInput[]) => {
      if (!vaultOn()) return api<Expense[]>("/api/expenses", { method: "POST", json: rows.length === 1 ? rows[0] : { expenses: rows } });
      // Encrypted: the server can't work out budget alerts for the phones, so the browser does (after the save).
      const before = await plainData(qc).catch(() => null);
      const created = await sealed.createExpenses(rows);
      if (before) void relayAfterExpenses(qc, before, created);
      return created;
    },
    onSuccess: (rows) => {
      patchPoints(qc, rows);
      toast.success(rows.length === 1 ? `Added "${rows[0].particular}"` : `Added ${rows.length} expenses`);
      void invalidate("create"); // refresh in the background: the dialog closes right away
    },
  });
}

export function useUpdateExpense() {
  const invalidate = useInvalidateAfterExpenses();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id: string; input: Partial<ExpenseInput> }) =>
      vaultOn() ? sealed.updateExpense(await plainData(qc), id, input) : api<Expense>(`/api/expenses/${id}`, { method: "PATCH", json: input }),
    onSuccess: (saved) => {
      patchPoints(qc, [saved]);
      toast.success("Expense updated");
      void invalidate("update"); // refresh in the background: the dialog closes right away
    },
  });
}

export function useDeleteExpenses() {
  const invalidate = useInvalidateAfterExpenses();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[]) => api<{ deleted: number }>("/api/expenses", { method: "DELETE", json: { ids } }),
    // Gone from the screen at once; put back if the server refuses.
    onMutate: (ids) => removeExpenses(qc, ids),
    onSuccess: ({ deleted }) => {
      toast.success(deleted === 1 ? "Expense deleted" : `${deleted} expenses deleted`);
      void invalidate("delete"); // refresh in the background: the dialog closes right away
    },
    onError: (e, _ids, restore) => {
      restore?.();
      toast.error(errorMessage(e));
    },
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
    onSuccess: () => void qc.invalidateQueries(),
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
    onSuccess: () => void Promise.all([staleVault(qc), qc.invalidateQueries({ queryKey: keys.loans })]),
  });
}

export function useDeleteLoan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/loans/${id}`, { method: "DELETE" }),
    onSuccess: () => void Promise.all([staleVault(qc), qc.invalidateQueries({ queryKey: keys.loans })]),
    onError: (e) => toast.error(errorMessage(e)),
  });
}

/* Budgets ------------------------------------------------------------- */

export function useBudgets() {
  const qc = useQueryClient();
  return hydrationSafe(useQuery({
    queryKey: keys.budgets,
    queryFn: async () => (vaultOn() ? (await plainData(qc)).budgets : api<Budget[]>("/api/budgets")),
  }));
}

export function useSaveBudget() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: BudgetInput & { id?: string }) =>
      vaultOn()
        ? sealed.saveBudget({ id, ...input })
        : id
          ? api<Budget>(`/api/budgets/${id}`, { method: "PATCH", json: input })
          : api<Budget>("/api/budgets", { method: "POST", json: input }),
    onSuccess: (saved) => {
      // Show it straight away; the refresh confirms it.
      qc.setQueryData<Budget[]>(keys.budgets, (list) => (list ? [...list.filter((b) => b.id !== saved.id), saved] : list));
      void Promise.all([staleVault(qc), qc.invalidateQueries({ queryKey: keys.budgets })]);
    },
  });
}

export function useDeleteBudget() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/budgets/${id}`, { method: "DELETE" }).then(() => id),
    onSuccess: (id) => {
      qc.setQueryData<Budget[]>(keys.budgets, (list) => list?.filter((b) => b.id !== id));
      void Promise.all([staleVault(qc), qc.invalidateQueries({ queryKey: keys.budgets })]);
    },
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
    onSuccess: () => void Promise.all([staleVault(qc), qc.invalidateQueries({ queryKey: keys.cash }), qc.invalidateQueries({ queryKey: ["points"] })]),
  });
}

/** Move money between accounts (contra entry). */
export function useTransferCash() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CashTransferInput) =>
      vaultOn() ? sealed.transferCash(input) : api<CashEntry[]>("/api/cash/transfer", { method: "POST", json: input }),
    onSuccess: () => void Promise.all([staleVault(qc), qc.invalidateQueries({ queryKey: keys.cash })]),
  });
}

/** Rename or delete a bank: every money entry, transfer and expense that uses it changes. */
export function useChangeBank() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: BankChangeInput) =>
      vaultOn()
        ? sealed.changeBank(await plainData(qc), input)
        : api<{ cash: number; expenses: number; deleted: number }>("/api/cash/bank", { method: "POST", json: input }),
    // Expenses change too (their source), so everything that shows them is refreshed.
    onSuccess: () => void Promise.all([staleVault(qc), qc.invalidateQueries()]),
    onError: (e) => toast.error(errorMessage(e)),
  });
}

export function useDeleteCash() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/cash/${id}`, { method: "DELETE" }),
    onSuccess: () => void Promise.all([staleVault(qc), qc.invalidateQueries({ queryKey: keys.cash })]),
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

/* EMIs & bills -------------------------------------------------------- */

export function useEmis() {
  const qc = useQueryClient();
  return hydrationSafe(
    useQuery({
      queryKey: keys.emis,
      queryFn: async () => (vaultOn() ? (await plainData(qc)).emis : api<Emi[]>("/api/emis")),
    }),
  );
}

/** Puts a saved EMI into the cached list straight away; the refresh confirms it. */
function patchEmi(qc: QueryClient, saved: Emi) {
  qc.setQueryData<Emi[]>(keys.emis, (list) => (list ? [...list.filter((e) => e.id !== saved.id), saved] : list));
}

export function useSaveEmi() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: EmiInput & { id?: string }) =>
      vaultOn()
        ? sealed.saveEmi({ id, ...input })
        : id
          ? api<Emi>(`/api/emis/${id}`, { method: "PATCH", json: input })
          : api<Emi>("/api/emis", { method: "POST", json: input }),
    onSuccess: (saved) => {
      patchEmi(qc, saved);
      void Promise.all([staleVault(qc), qc.invalidateQueries({ queryKey: keys.emis })]);
    },
  });
}

export function useDeleteEmi() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/emis/${id}`, { method: "DELETE" }).then(() => id),
    onSuccess: (id) => {
      qc.setQueryData<Emi[]>(keys.emis, (list) => list?.filter((e) => e.id !== id));
      void Promise.all([staleVault(qc), qc.invalidateQueries({ queryKey: keys.emis })]);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}

/** Marks an instalment paid; with `record`, its expense is added too (so balances and budgets update). */
export function usePayEmi() {
  const qc = useQueryClient();
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: ({ emi, input }: { emi: Emi; input: EmiPayInput }) =>
      vaultOn() ? sealed.payEmi(emi, input) : api<Emi>(`/api/emis/${emi.id}/pay`, { method: "POST", json: input }),
    onSuccess: (saved, { input }) => {
      patchEmi(qc, saved);
      void Promise.all([staleVault(qc), qc.invalidateQueries({ queryKey: keys.emis }), input.record !== false ? invalidate() : null]);
    },
  });
}

export function useUnpayEmi() {
  const qc = useQueryClient();
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: ({ emi, month, removeExpense }: { emi: Emi; month: string; removeExpense: boolean }) =>
      api<Emi>(`/api/emis/${emi.id}/pay${qs({ month, expense: removeExpense ? "1" : undefined })}`, { method: "DELETE" }).then((saved) =>
        vaultOn() ? { ...saved, name: emi.name, amount: emi.amount, note: emi.note, sourceType: emi.sourceType, bankName: emi.bankName } : saved,
      ),
    onSuccess: (saved, { removeExpense }) => {
      patchEmi(qc, saved);
      void Promise.all([staleVault(qc), qc.invalidateQueries({ queryKey: keys.emis }), removeExpense ? invalidate() : null]);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}

/* Credit Book (Totalio Business) ---------------------------- */

/** Credit Book company details (shop name, biller, phone); null until saved. */
export function useBusinessProfile(opts: { enabled?: boolean } = {}) {
  return useQuery({ queryKey: keys.businessProfile, queryFn: () => api<BusinessProfile | null>("/api/business-profile"), enabled: opts.enabled ?? true, staleTime: 5 * 60_000 });
}

export function useSaveBusinessProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: BusinessProfileInput) => api<BusinessProfile>("/api/business-profile", { method: "PUT", json: input }),
    onSuccess: (saved) => qc.setQueryData(keys.businessProfile, saved),
  });
}

/* Tax invoices (Totalio Business) ---------------------------- */

/** Newest first. */
export function useInvoices(opts: { enabled?: boolean } = {}) {
  const qc = useQueryClient();
  return hydrationSafe(
    useQuery({
      queryKey: keys.invoices,
      queryFn: async () => (vaultOn() ? [...(await plainData(qc)).invoices].sort((a, b) => b.createdAt.localeCompare(a.createdAt)) : api<TaxInvoice[]>("/api/invoices")),
      enabled: opts.enabled ?? true,
    }),
  );
}

export function useCreateInvoice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: TaxInvoiceInput) => (vaultOn() ? sealed.createInvoice(input) : api<TaxInvoice>("/api/invoices", { method: "POST", json: input })),
    onSuccess: (saved) => {
      qc.setQueryData<TaxInvoice[]>(keys.invoices, (list) => (list ? [saved, ...list.filter((i) => i.id !== saved.id)] : list));
      void Promise.all([staleVault(qc), qc.invalidateQueries({ queryKey: keys.invoices })]);
    },
  });
}

/** Fixes a saved invoice or bill (same number). */
export function useUpdateInvoice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: TaxInvoiceInput }) =>
      vaultOn() ? sealed.updateInvoice(id, input) : api<TaxInvoice>(`/api/invoices/${id}`, { method: "PATCH", json: input }),
    onSuccess: (saved) => {
      qc.setQueryData<TaxInvoice[]>(keys.invoices, (list) => list?.map((i) => (i.id === saved.id ? saved : i)));
      void Promise.all([staleVault(qc), qc.invalidateQueries({ queryKey: keys.invoices })]);
    },
  });
}

export function useDeleteInvoice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/invoices/${id}`, { method: "DELETE" }).then(() => id),
    onSuccess: (id) => {
      qc.setQueryData<TaxInvoice[]>(keys.invoices, (list) => list?.filter((i) => i.id !== id));
      void Promise.all([staleVault(qc), qc.invalidateQueries({ queryKey: keys.invoices })]);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}

/** Takes the next unique invoice number ("INV-0007") from the server: one per invoice made. */
export function useTakeInvoiceNumber() {
  return useMutation({ mutationFn: () => api<{ number: string }>("/api/business-profile/invoice-number", { method: "POST" }) });
}

export function useParties(opts: { enabled?: boolean } = {}) {
  const qc = useQueryClient();
  return hydrationSafe(
    useQuery({
      queryKey: keys.parties,
      enabled: opts.enabled ?? true,
      queryFn: async () => (vaultOn() ? (await plainData(qc)).parties : api<Party[]>("/api/parties")),
    }),
  );
}

function patchParty(qc: QueryClient, saved: Party) {
  qc.setQueryData<Party[]>(keys.parties, (list) => (list ? [...list.filter((p) => p.id !== saved.id), saved] : list));
}

export function useSaveParty() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: PartyInput & { id?: string }) =>
      vaultOn()
        ? sealed.saveParty({ id, ...input })
        : id
          ? api<Party>(`/api/parties/${id}`, { method: "PATCH", json: input })
          : api<Party>("/api/parties", { method: "POST", json: input }),
    onSuccess: (saved) => {
      // Encrypted saves come back without the (sealed) entries: keep the ones already shown.
      const old = qc.getQueryData<Party[]>(keys.parties)?.find((p) => p.id === saved.id);
      patchParty(qc, vaultOn() && old ? { ...saved, entries: old.entries } : saved);
      void Promise.all([staleVault(qc), qc.invalidateQueries({ queryKey: keys.parties })]);
    },
  });
}

export function useDeleteParty() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/parties/${id}`, { method: "DELETE" }).then(() => id),
    onSuccess: (id) => {
      qc.setQueryData<Party[]>(keys.parties, (list) => list?.filter((p) => p.id !== id));
      void Promise.all([staleVault(qc), qc.invalidateQueries({ queryKey: keys.parties })]);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}

/** Credit or a payment; a payment can also go into an account (money in, or an expense). Resolves to the new entry's id. */
export function useAddPartyEntry() {
  const qc = useQueryClient();
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: async ({ party, input }: { party: Party; input: PartyEntryInput }): Promise<string> => {
      if (vaultOn()) return sealed.addPartyEntry(await plainData(qc), party, input);
      const saved = await api<Party>(`/api/parties/${party.id}/entries`, { method: "POST", json: input });
      patchParty(qc, saved);
      const had = new Set(party.entries.map((e) => e.id));
      return saved.entries.find((e) => !had.has(e.id))?.id ?? "";
    },
    onSuccess: (_r, { input }) => {
      void Promise.all([staleVault(qc), qc.invalidateQueries({ queryKey: keys.parties }), input.addTo ? invalidate() : null]);
    },
  });
}

export function useDeletePartyEntry() {
  const qc = useQueryClient();
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: ({ id, keepLinked }: { id: string; keepLinked?: boolean }) =>
      api<Party>(`/api/party-entries/${id}${keepLinked ? "?keep=1" : ""}`, { method: "DELETE" }).then(() => id),
    onSuccess: (id) => {
      qc.setQueryData<Party[]>(keys.parties, (list) => list?.map((p) => ({ ...p, entries: p.entries.filter((e) => e.id !== id) })));
      void Promise.all([staleVault(qc), qc.invalidateQueries({ queryKey: keys.parties }), invalidate()]);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}

/* Savings (every plan) ------------------------------------------------- */

export function useSavings() {
  const qc = useQueryClient();
  return hydrationSafe(
    useQuery({
      queryKey: keys.savings,
      queryFn: async () => (vaultOn() ? (await plainData(qc)).savings : api<Saving[]>("/api/savings")),
    }),
  );
}

export function useSaveSaving() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: SavingInput & { id?: string }) =>
      vaultOn()
        ? sealed.saveSaving({ id, ...input })
        : id
          ? api<Saving>(`/api/savings/${id}`, { method: "PATCH", json: input })
          : api<Saving>("/api/savings", { method: "POST", json: input }),
    onSuccess: (saved) => {
      qc.setQueryData<Saving[]>(keys.savings, (list) => (list ? [...list.filter((s) => s.id !== saved.id), saved] : list));
      void Promise.all([staleVault(qc), qc.invalidateQueries({ queryKey: keys.savings })]);
    },
  });
}

/** Deleting a Savings also removes its money rows, so the money is back in its accounts. */
export function useDeleteSaving() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/savings/${id}`, { method: "DELETE" }).then(() => id),
    onSuccess: (id) => {
      qc.setQueryData<Saving[]>(keys.savings, (list) => list?.filter((s) => s.id !== id));
      qc.setQueryData<CashEntry[]>(keys.cash, (list) => list?.filter((c) => c.savingId !== id));
      void Promise.all([staleVault(qc), qc.invalidateQueries({ queryKey: keys.savings }), qc.invalidateQueries({ queryKey: keys.cash })]);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}

/** Put money into a Savings, or take it out (one money row). */
export function useMoveSaving() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ saving, input }: { saving: Saving; input: SavingMoveInput }) => {
      if (!vaultOn()) return api<CashEntry>(`/api/savings/${saving.id}/move`, { method: "POST", json: input });
      const before = await plainData(qc);
      const row = await sealed.moveSaving(before, saving, input, qc.getQueryData<Settings>(keys.settings)?.currency ?? "INR");
      // Encrypted: the server can't work out the milestone or withdrawal alert for the phones, so the browser does.
      void relayAfterSavingMove(qc, before, saving, row);
      return row;
    },
    onSuccess: (row) => {
      qc.setQueryData<CashEntry[]>(keys.cash, (list) => (list ? [row, ...list.filter((c) => c.id !== row.id)] : list));
      void Promise.all([staleVault(qc), qc.invalidateQueries({ queryKey: keys.cash })]);
    },
  });
}

/** The old "Savings" category: its expenses become money put into this Savings, and the category is deleted. */
export function useImportSavingsCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ saving, categoryId }: { saving: Saving; categoryId: string }) =>
      vaultOn()
        ? sealed.importSavingsCategory(await plainData(qc), saving, categoryId)
        : api<{ moved: number }>(`/api/savings/${saving.id}/import`, { method: "POST", json: { categoryId } }),
    // Expenses, categories, budgets and money all change.
    onSuccess: () => void Promise.all([staleVault(qc), qc.invalidateQueries()]),
  });
}
