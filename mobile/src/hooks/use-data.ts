import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { api, ApiRequestError, errorMessage, qs } from "~/lib/api";
import { toast } from "~/components/ui/toast";
import { enqueueExpenseDelete, isLocalId, newLocalId, sendOrQueue, takeQueuedAfterFailure } from "~/lib/outbox";
import { isOnline } from "~/lib/query-client";
import { useUiStore } from "~/stores/ui-store";
import { emiInputSchema, partyInputSchema } from "@/lib/validation";
import type { BankChangeInput, CashTransferInput, BusinessProfileInput, BudgetInput, CashInput, CategoryInput, EmiInput, EmiPayInput, ExpenseInput, LoanInput, PartyEntryInput, PartyInput, SavingInput, SavingMoveInput, Backup } from "@/lib/validation";
import type { Budget, BusinessProfile, CashEntry, Category, DateRange, Emi, Expense, ExpensePoint, LoanEntry, Paginated, Party, Saving, Settings } from "@/lib/types";
import { normalizeSource } from "@/lib/sources";
import { roundMoney } from "@/lib/money";
import type { TaxInvoice, TaxInvoiceInput } from "@/lib/tax-invoice";
import { requireKey, vaultOn } from "@/stores/vault-store";
import { loadPlainData, VAULT_DATA_KEY } from "~/lib/vault";
import * as local from "@/lib/vault/local";
import * as sealed from "@/lib/vault/ops";
import { importIntoVault } from "@/lib/vault/import";
import { alertAfterExpenses, alertAfterSavingMove } from "~/lib/alert-notify";

/*
 * The website's data hooks (src/hooks/use-data.ts), against the same API, with
 * the same query keys and the same instant cache updates. On the phone, writes
 * to expenses, money, borrow/lend and budgets also work offline: they're queued
 * (lib/outbox.ts) and shown at once with a temporary id, then sent when online.
 *
 * End-to-end encrypted accounts (Totalio Business), as on the website: every
 * query is answered from the decrypted rows (fetched once and shared, kept in
 * memory only), and every write is sealed on the phone first (src/lib/vault/ops.ts)
 * and needs a connection. Same keys as the website, so the data is the same on
 * every device once unlocked with the passphrase (lib/vault.ts).
 */

const plainData = (qc: QueryClient) => qc.fetchQuery({ queryKey: VAULT_DATA_KEY, queryFn: loadPlainData, staleTime: 2_000 });

/** Encrypted writes are sealed here and need the server's answer straight away (no offline queue). */
function sealedOnline() {
  if (!isOnline()) throw new Error("You are offline. Connect to the internet to save changes to your encrypted data.");
}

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

function patchCategory(qc: QueryClient, saved: Category) {
  qc.setQueryData<Category[]>(keys.categories, (list) => {
    if (!list) return list;
    const old = list.find((c) => c.id === saved.id);
    if (!old) return [...list, saved];
    return list.map((c) => (c.id === saved.id ? { ...saved, total: old.total, expenseCount: old.expenseCount, dependentIds: old.dependentIds } : c));
  });
}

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
    if (qc.getQueryData(["expense", e.id])) qc.setQueryData(["expense", e.id], e);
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

/** Offline: new rows go to the top of the first page of every cached list too. */
function prependToLists(qc: QueryClient, rows: Expense[]) {
  qc.setQueriesData<Paginated<Expense>>({ queryKey: ["expenses"] }, (page) =>
    page && page.page === 1
      ? { ...page, items: [...rows, ...page.items].slice(0, page.pageSize), total: page.total + rows.length, sum: (cents(page.sum) + rows.reduce((t, r) => t + cents(r.amount), 0)) / 100 }
      : page,
  );
}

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

/** An expense as it will look once saved (offline stand-in). */
function localExpense(input: ExpenseInput, id = newLocalId(), base?: Expense): Expense {
  const now = new Date().toISOString();
  const src = normalizeSource(input.sourceType ?? base?.sourceType, input.bankName ?? base?.bankName);
  return {
    id,
    categoryId: String(input.categoryId ?? base?.categoryId ?? ""),
    particular: String(input.particular ?? base?.particular ?? "").trim(),
    amount: roundMoney(Number(input.amount ?? base?.amount ?? 0)),
    expenseDate: String(input.expenseDate ?? base?.expenseDate ?? now.slice(0, 10)),
    description: (input.description ?? base?.description ?? null) || null,
    notes: (input.notes ?? base?.notes ?? null) || null,
    sourceType: src.sourceType,
    bankName: src.bankName,
    createdAt: base?.createdAt ?? now,
    updatedAt: now,
  };
}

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

export function useCategories() {
  const qc = useQueryClient();
  return useQuery({
    queryKey: keys.categories,
    queryFn: async () => (vaultOn() ? local.categoriesWithTotals(await plainData(qc)) : api<Category[]>("/api/categories")),
  });
}

export function useCategory(id: string | null) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: keys.category(id ?? ""),
    queryFn: async () => {
      if (!vaultOn()) return api<Category>(`/api/categories/${id}`);
      const c = local.categoriesWithTotals(await plainData(qc)).find((x) => x.id === id);
      if (!c) throw new ApiRequestError(404, "Category not found");
      return c;
    },
    enabled: !!id,
  });
}

export function useExpensePoints(range: DateRange, opts: { enabled?: boolean } = {}) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: keys.points(range),
    queryFn: async () =>
      vaultOn() ? local.expensePoints(await plainData(qc), range) : api<ExpensePoint[]>(`/api/data${qs({ from: range.from, to: range.to })}`),
    placeholderData: keepPreviousData,
    enabled: opts.enabled ?? true,
  });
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
  return useQuery({
    queryKey: keys.expenses(q),
    queryFn: async () => (vaultOn() ? local.listExpenses(await plainData(qc), q) : api<Paginated<Expense>>(`/api/expenses${expenseQueryString(q)}`)),
    placeholderData: keepPreviousData,
  });
}

export function useExpense(id: string | null) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: keys.expense(id ?? ""),
    queryFn: async () => {
      if (!vaultOn()) return api<Expense>(`/api/expenses/${id}`);
      const e = (await plainData(qc)).expenses.find((x) => x.id === id);
      if (!e) throw new ApiRequestError(404, "Expense not found");
      return e;
    },
    enabled: !!id && !isLocalId(id),
    // A row still waiting to sync: show what the lists hold.
    initialData: () => {
      if (!id) return undefined;
      for (const [, page] of qc.getQueriesData<Paginated<Expense>>({ queryKey: ["expenses"] })) {
        const hit = page?.items.find((e) => e.id === id);
        if (hit) return hit;
      }
      return undefined;
    },
  });
}

export function useSettingsQuery() {
  return useQuery({ queryKey: keys.settings, queryFn: () => api<Settings>("/api/settings"), staleTime: 5 * 60_000 });
}

/* Mutations ----------------------------------------------------------- */

function useInvalidateAll() {
  const qc = useQueryClient();
  return () =>
    isOnline()
      ? Promise.all([
          qc.invalidateQueries({ queryKey: ["categories"] }),
          qc.invalidateQueries({ queryKey: ["budgets"] }),
          qc.invalidateQueries({ queryKey: ["points"] }),
          qc.invalidateQueries({ queryKey: ["expenses"] }),
          qc.invalidateQueries({ queryKey: ["expense"] }),
          qc.invalidateQueries({ queryKey: ["billing"] }),
        ])
      : Promise.resolve([]);
}

/**
 * After adding, editing or deleting expenses: the same data as useInvalidateAll, but
 * only what the save can have changed is reloaded now (as on the website):
 *  - the charts' points and the open expense were already patched from the server's answer
 *    (patchPoints / removeExpenses), so they're only marked stale;
 *  - the plan only changes on the free plan (its entry count), so a paid or unlimited plan isn't reloaded.
 */
function useInvalidateAfterExpenses() {
  const qc = useQueryClient();
  return () => {
    if (!isOnline()) return Promise.resolve([]);
    const plan = qc.getQueryData<{ billing?: { state?: string } }>(["billing"])?.billing?.state;
    return Promise.all([
      qc.invalidateQueries({ queryKey: ["categories"] }),
      qc.invalidateQueries({ queryKey: ["budgets"] }),
      qc.invalidateQueries({ queryKey: ["points"], refetchType: "none" }),
      qc.invalidateQueries({ queryKey: ["expenses"] }),
      qc.invalidateQueries({ queryKey: ["expense"], refetchType: "none" }),
      qc.invalidateQueries({ queryKey: ["billing"], refetchType: plan === "paid" || plan === "off" ? "none" : "active" }),
    ]);
  };
}

// Offline, or online but the save couldn't get through (it's queued and sent again shortly).
const offlineNote = () => {
  const why = takeQueuedAfterFailure();
  if (why === "server") return "Saved on this phone. Totalio's server is busy, so it will sync in a moment.";
  return why || !isOnline() ? "Saved on this phone. It will sync when you're back online." : undefined;
};

export function useCreateCategory() {
  const invalidate = useInvalidateAll();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CategoryInput) => {
      if (!vaultOn()) return api<Category>("/api/categories", { method: "POST", json: input });
      sealedOnline();
      return sealed.createCategory(await plainData(qc), input);
    },
    onSuccess: (c) => {
      patchCategory(qc, c);
      toast.success(`Category "${c.name}" created`);
      void invalidate();
    },
  });
}

export function useUpdateCategory() {
  const invalidate = useInvalidateAll();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id: string; input: Partial<CategoryInput> }) => {
      if (!vaultOn()) return api<Category>(`/api/categories/${id}`, { method: "PATCH", json: input });
      sealedOnline();
      return sealed.updateCategory(await plainData(qc), id, input);
    },
    onSuccess: (c) => {
      patchCategory(qc, c);
      toast.success(`Category "${c.name}" saved`);
      void invalidate();
    },
  });
}

export function useDeleteCategory() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (c: Pick<Category, "id" | "name">) => api(`/api/categories/${c.id}`, { method: "DELETE" }).then(() => c),
    onSuccess: (c) => {
      toast.success(`Category "${c.name}" deleted`);
      void invalidate();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}

export function useCreateExpenses() {
  const invalidate = useInvalidateAfterExpenses();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (rows: ExpenseInput[]) => {
      if (vaultOn()) {
        sealedOnline();
        // Encrypted: the server can't work out budget alerts, so this phone does (after the save).
        const before = await plainData(qc).catch(() => null);
        const created = await sealed.createExpenses(rows);
        if (before) void alertAfterExpenses(qc, before, created);
        return created;
      }
      return sendOrQueue<Expense[]>(
        {
          method: "POST",
          path: "/api/expenses",
          json: rows.length === 1 ? rows[0] : { expenses: rows },
          label: rows.length === 1 ? `Add "${rows[0].particular}"` : `Add ${rows.length} expenses`,
        },
        () => rows.map((r) => localExpense(r)),
      );
    },
    onSuccess: (rows) => {
      patchPoints(qc, rows);
      if (rows.some((r) => isLocalId(r.id))) prependToLists(qc, rows);
      toast.success(rows.length === 1 ? `Added "${rows[0].particular}"` : `Added ${rows.length} expenses`, { description: offlineNote() });
      void invalidate();
    },
  });
}

export function useUpdateExpense() {
  const invalidate = useInvalidateAfterExpenses();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id: string; input: Partial<ExpenseInput> }) => {
      if (vaultOn()) {
        sealedOnline();
        return sealed.updateExpense(await plainData(qc), id, input);
      }
      return sendOrQueue<Expense>(
        { method: "PATCH", path: `/api/expenses/${id}`, json: input, label: `Edit "${input.particular ?? "expense"}"` },
        () => localExpense(input as ExpenseInput, id, qc.getQueryData<Expense>(keys.expense(id))),
      );
    },
    onSuccess: (saved) => {
      patchPoints(qc, [saved]);
      toast.success("Expense updated", { description: offlineNote() });
      void invalidate();
    },
  });
}

export function useDeleteExpenses() {
  const invalidate = useInvalidateAfterExpenses();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (ids: string[]) => {
      if (!isOnline() || ids.some(isLocalId)) {
        enqueueExpenseDelete(ids);
        return { deleted: ids.length };
      }
      return api<{ deleted: number }>("/api/expenses", { method: "DELETE", json: { ids } });
    },
    onMutate: (ids) => removeExpenses(qc, ids),
    onSuccess: ({ deleted }) => {
      toast.success(deleted === 1 ? "Expense deleted" : `${deleted} expenses deleted`, { description: offlineNote() });
      void invalidate();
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
      useUiStore.getState().resetRanges();
      toast.success("Settings saved");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}

export type DataActionResult = {
  mode?: "replace" | "merge";
  categories?: number;
  expenses?: number;
  settings?: boolean;
  categoriesCreated?: number;
  categoriesMatched?: number;
  expensesSkipped?: number;
  olderLeftOut?: number;
};

export function useDataAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: { action: "restore" | "merge"; backup: unknown } | { action: "sample" } | { action: "clear" }): Promise<DataActionResult> => {
      if (!vaultOn() || body.action === "clear") return api<DataActionResult>("/api/backup", { method: "POST", json: body, timeoutMs: 90_000 });
      // Encrypted: the file is matched and sealed on the phone.
      if (body.action === "sample") throw new Error("Sample data isn't available on end-to-end encrypted accounts.");
      sealedOnline();
      return importIntoVault(requireKey(), body.backup as Backup, body.action === "restore" ? "replace" : "merge", await plainData(qc));
    },
    onSuccess: () => void qc.invalidateQueries(),
    onError: (e) => toast.error(errorMessage(e)),
  });
}

/* Borrowing & lending ------------------------------------------------- */

export function useLoans(opts: { enabled?: boolean } = {}) {
  const qc = useQueryClient();
  return useQuery({ queryKey: keys.loans, queryFn: async () => (vaultOn() ? local.sortLoans(await plainData(qc)) : api<LoanEntry[]>("/api/loans")), enabled: opts.enabled ?? true });
}

function localLoan(input: LoanInput, id = newLocalId()): LoanEntry {
  const now = new Date().toISOString();
  const amount = roundMoney(Number(input.amount ?? 0));
  const repaid = roundMoney(Number(input.repaid ?? 0));
  return {
    id,
    type: input.type,
    person: String(input.person ?? "").trim(),
    amount,
    repaid,
    outstanding: Math.max(0, roundMoney(amount - repaid)),
    settled: amount > 0 && repaid >= amount,
    loanDate: String(input.loanDate ?? now.slice(0, 10)),
    dueDate: (input.dueDate as string | null | undefined) ?? null,
    note: (input.note as string | null | undefined) ?? null,
    createdAt: now,
    updatedAt: now,
  };
}

export function useSaveLoan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...input }: LoanInput & { id?: string }) => {
      if (vaultOn()) {
        sealedOnline();
        return sealed.saveLoan({ id, ...input });
      }
      return sendOrQueue<LoanEntry>(
        id
          ? { method: "PATCH", path: `/api/loans/${id}`, json: input, label: `Edit entry for ${input.person}` }
          : { method: "POST", path: "/api/loans", json: input, label: `${input.type === "LENT" ? "Lent to" : "Borrowed from"} ${input.person}` },
        () => {
          const row = localLoan(input as LoanInput, id);
          qc.setQueryData<LoanEntry[]>(keys.loans, (list) => (list ? [row, ...list.filter((l) => l.id !== row.id)] : [row]));
          return row;
        },
      );
    },
    onSuccess: () => void (isOnline() && qc.invalidateQueries({ queryKey: keys.loans })),
  });
}

export function useDeleteLoan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      sendOrQueue({ method: "DELETE", path: `/api/loans/${id}`, label: "Delete a borrow/lend entry" }, () => {
        qc.setQueryData<LoanEntry[]>(keys.loans, (list) => list?.filter((l) => l.id !== id));
        return { ok: true };
      }),
    onSuccess: () => void (isOnline() && qc.invalidateQueries({ queryKey: keys.loans })),
    onError: (e) => toast.error(errorMessage(e)),
  });
}

/* Budgets ------------------------------------------------------------- */

export function useBudgets() {
  const qc = useQueryClient();
  return useQuery({ queryKey: keys.budgets, queryFn: async () => (vaultOn() ? (await plainData(qc)).budgets : api<Budget[]>("/api/budgets")) });
}

export function useSaveBudget() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...input }: BudgetInput & { id?: string }) => {
      if (vaultOn()) {
        sealedOnline();
        return sealed.saveBudget({ id, ...input });
      }
      return sendOrQueue<Budget>(
        id ? { method: "PATCH", path: `/api/budgets/${id}`, json: input, label: "Edit a budget" } : { method: "POST", path: "/api/budgets", json: input, label: "Set a budget" },
        () => {
          const now = new Date().toISOString();
          return {
            id: id ?? newLocalId(),
            categoryId: (input.categoryId as string | null | undefined) || null,
            amount: roundMoney(Number(input.amount)),
            startDate: String(input.startDate ?? now.slice(0, 10)),
            alertAt: Number(input.alertAt ?? 80),
            rollover: !!input.rollover,
            note: (input.note as string | null | undefined) ?? null,
            createdAt: now,
            updatedAt: now,
          };
        },
      );
    },
    onSuccess: (saved) => {
      qc.setQueryData<Budget[]>(keys.budgets, (list) => (list ? [...list.filter((b) => b.id !== saved.id), saved] : list));
      if (isOnline()) void qc.invalidateQueries({ queryKey: keys.budgets });
    },
  });
}

export function useDeleteBudget() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => sendOrQueue({ method: "DELETE", path: `/api/budgets/${id}`, label: "Delete a budget" }, () => ({ ok: true })).then(() => id),
    onSuccess: (id) => {
      qc.setQueryData<Budget[]>(keys.budgets, (list) => list?.filter((b) => b.id !== id));
      if (isOnline()) void qc.invalidateQueries({ queryKey: keys.budgets });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}

/* Cash in hand ------------------------------------------------------- */

export function useCash(opts: { enabled?: boolean } = {}) {
  const qc = useQueryClient();
  return useQuery({ queryKey: keys.cash, queryFn: async () => (vaultOn() ? local.sortCash(await plainData(qc)) : api<CashEntry[]>("/api/cash")), enabled: opts.enabled ?? true });
}

export function useSaveCash() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...input }: CashInput & { id?: string }) => {
      if (vaultOn()) {
        sealedOnline();
        return sealed.saveCash({ id, ...input });
      }
      return sendOrQueue<CashEntry>(
        id ? { method: "PATCH", path: `/api/cash/${id}`, json: input, label: `Edit "${input.title}"` } : { method: "POST", path: "/api/cash", json: input, label: `Add money "${input.title}"` },
        () => {
          const now = new Date().toISOString();
          const src = normalizeSource(input.sourceType, input.bankName);
          const row: CashEntry = {
            id: id ?? newLocalId(),
            title: String(input.title ?? "").trim(),
            amount: roundMoney(Number(input.amount)),
            startDate: String(input.startDate),
            endDate: String(input.endDate ?? input.startDate),
            note: (input.note as string | null | undefined) ?? null,
            sourceType: src.sourceType,
            bankName: src.bankName,
            createdAt: now,
            updatedAt: now,
          };
          qc.setQueryData<CashEntry[]>(keys.cash, (list) => (list ? [row, ...list.filter((c) => c.id !== row.id)] : [row]));
          return row;
        },
      );
    },
    onSuccess: () => {
      if (isOnline()) void Promise.all([qc.invalidateQueries({ queryKey: keys.cash }), qc.invalidateQueries({ queryKey: ["points"] })]);
    },
  });
}

/** Move money between accounts (contra entry): two rows, one out and one in. Needs a connection. */
export function useTransferCash() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CashTransferInput) => {
      needOnline("move money between accounts");
      if (vaultOn()) return sealed.transferCash(input);
      return api<CashEntry[]>("/api/cash/transfer", { method: "POST", json: input });
    },
    onSuccess: (rows) => {
      qc.setQueryData<CashEntry[]>(keys.cash, (list) => (list ? [...rows, ...list.filter((c) => !rows.some((r) => r.id === c.id))] : list));
      void qc.invalidateQueries({ queryKey: keys.cash });
    },
  });
}

/** Rename or delete a bank: every money entry, transfer and expense that uses it changes. Needs a connection (it touches many rows at once). */
export function useChangeBank() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: BankChangeInput) => {
      if (!isOnline()) throw new Error("You are offline. Connect to the internet to rename or delete a bank.");
      if (vaultOn()) return sealed.changeBank(await plainData(qc), input);
      return api<{ cash: number; expenses: number; deleted: number }>("/api/cash/bank", { method: "POST", json: input });
    },
    // Expenses change too (their source), so everything that shows them is refreshed.
    onSuccess: () => void qc.invalidateQueries(),
    onError: (e) => toast.error(errorMessage(e)),
  });
}

export function useDeleteCash() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      sendOrQueue({ method: "DELETE", path: `/api/cash/${id}`, label: "Delete a money entry" }, () => {
        qc.setQueryData<CashEntry[]>(keys.cash, (list) => list?.filter((c) => c.id !== id));
        return { ok: true };
      }),
    onSuccess: () => void (isOnline() && qc.invalidateQueries({ queryKey: keys.cash })),
    onError: (e) => toast.error(errorMessage(e)),
  });
}

/* EMIs & monthly bills (every plan) ------------------------------------ */

/** Writes that move money (an expense is added or removed) need the server's answer straight away. */
function needOnline(what: string) {
  if (!isOnline()) throw new Error(`You are offline. Connect to the internet to ${what}.`);
}

/** Also refreshes balances: paying with "add to my expenses" (or undoing it) changes an account. */
function useInvalidateMoney() {
  const qc = useQueryClient();
  const invalidate = useInvalidateAll();
  return () => Promise.all([invalidate(), qc.invalidateQueries({ queryKey: keys.cash })]);
}

export function useEmis(opts: { enabled?: boolean } = {}) {
  const qc = useQueryClient();
  return useQuery({ queryKey: keys.emis, queryFn: async () => (vaultOn() ? (await plainData(qc)).emis : api<Emi[]>("/api/emis")), enabled: opts.enabled ?? true });
}

/** Puts a saved EMI into the cached list straight away; the refresh confirms it. */
function patchEmi(qc: QueryClient, saved: Emi) {
  qc.setQueryData<Emi[]>(keys.emis, (list) => (list ? [...list.filter((e) => e.id !== saved.id), saved] : [saved]));
}

/** An EMI as it will look once saved (offline stand-in). */
function localEmi(input: EmiInput, id: string, base?: Emi): Emi {
  const v = emiInputSchema.parse(input);
  const now = new Date().toISOString();
  const src = normalizeSource(v.sourceType, v.bankName);
  return {
    id,
    kind: v.kind,
    name: v.name,
    amount: roundMoney(v.amount),
    startMonth: v.startMonth,
    endMonth: v.kind === "EMI" ? v.endMonth : null,
    dueDay: v.dueDay,
    remindDays: v.remindDays,
    categoryId: v.categoryId,
    sourceType: src.sourceType,
    bankName: src.bankName,
    note: v.note ?? null,
    closedAt: v.closed ? (base?.closedAt ?? now) : null,
    payments: base?.payments ?? [],
    createdAt: base?.createdAt ?? now,
    updatedAt: now,
  };
}

export function useSaveEmi() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...input }: EmiInput & { id?: string }) => {
      if (vaultOn()) {
        sealedOnline();
        return sealed.saveEmi({ id, ...input });
      }
      return sendOrQueue<Emi>(
        id ? { method: "PATCH", path: `/api/emis/${id}`, json: input, label: `Edit "${input.name}"` } : { method: "POST", path: "/api/emis", json: input, label: `Add "${input.name}"` },
        () => localEmi(input, id ?? newLocalId(), id ? qc.getQueryData<Emi[]>(keys.emis)?.find((e) => e.id === id) : undefined),
      );
    },
    onSuccess: (saved) => {
      patchEmi(qc, saved);
      if (isOnline()) void qc.invalidateQueries({ queryKey: keys.emis });
    },
  });
}

export function useDeleteEmi() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => sendOrQueue({ method: "DELETE", path: `/api/emis/${id}`, label: "Delete an EMI or bill" }, () => ({ ok: true })).then(() => id),
    onSuccess: (id) => {
      qc.setQueryData<Emi[]>(keys.emis, (list) => list?.filter((e) => e.id !== id));
      if (isOnline()) void qc.invalidateQueries({ queryKey: keys.emis });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}

/** Marks an instalment paid; with `record`, its expense is added too (so balances and budgets update). Needs a connection. */
export function usePayEmi() {
  const qc = useQueryClient();
  const invalidate = useInvalidateMoney();
  return useMutation({
    mutationFn: async ({ emi, input }: { emi: Emi; input: EmiPayInput }) => {
      needOnline("mark it paid");
      if (isLocalId(emi.id)) throw new Error(`"${emi.name}" is still waiting to sync. Try again in a moment.`);
      if (vaultOn()) return sealed.payEmi(emi, input);
      return api<Emi>(`/api/emis/${emi.id}/pay`, { method: "POST", json: input });
    },
    onSuccess: (saved, { input }) => {
      patchEmi(qc, saved);
      void Promise.all([qc.invalidateQueries({ queryKey: keys.emis }), input.record !== false ? invalidate() : null]);
    },
  });
}

export function useUnpayEmi() {
  const qc = useQueryClient();
  const invalidate = useInvalidateMoney();
  return useMutation({
    mutationFn: async ({ emi, month, removeExpense }: { emi: Emi; month: string; removeExpense: boolean }) => {
      needOnline("undo the payment");
      const saved = await api<Emi>(`/api/emis/${emi.id}/pay${qs({ month, expense: removeExpense ? "1" : undefined })}`, { method: "DELETE" });
      // Encrypted: the server answers with placeholders; the readable fields are the ones already shown.
      return vaultOn() ? { ...saved, name: emi.name, amount: emi.amount, note: emi.note, sourceType: emi.sourceType, bankName: emi.bankName } : saved;
    },
    onSuccess: (saved, { removeExpense }) => {
      patchEmi(qc, saved);
      void Promise.all([qc.invalidateQueries({ queryKey: keys.emis }), removeExpense ? invalidate() : null]);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}

/* Credit Book (Totalio Business) --------------------------------------------- */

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

/** Takes the next unique invoice number ("INV-0007") from the server: one per invoice made. */
export function useTakeInvoiceNumber() {
  return useMutation({ mutationFn: () => api<{ number: string }>("/api/business-profile/invoice-number", { method: "POST" }) });
}

/** Only fetch for Business accounts (the server refuses the others). */
export function useParties(opts: { enabled?: boolean } = {}) {
  const qc = useQueryClient();
  return useQuery({ queryKey: keys.parties, queryFn: async () => (vaultOn() ? (await plainData(qc)).parties : api<Party[]>("/api/parties")), enabled: opts.enabled ?? true });
}

function patchParty(qc: QueryClient, saved: Party) {
  qc.setQueryData<Party[]>(keys.parties, (list) => (list ? [...list.filter((p) => p.id !== saved.id), saved] : [saved]));
}

export function useSaveParty() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...input }: PartyInput & { id?: string }) => {
      if (vaultOn()) {
        sealedOnline();
        const saved = await sealed.saveParty({ id, ...input });
        // Encrypted saves come back without the (sealed) entries: keep the ones already shown.
        const old = qc.getQueryData<Party[]>(keys.parties)?.find((p) => p.id === saved.id);
        return old ? { ...saved, entries: old.entries } : saved;
      }
      return sendOrQueue<Party>(
        id ? { method: "PATCH", path: `/api/parties/${id}`, json: input, label: `Edit ${input.name}` } : { method: "POST", path: "/api/parties", json: input, label: `Add ${input.name}` },
        () => {
          const v = partyInputSchema.parse(input);
          const old = id ? qc.getQueryData<Party[]>(keys.parties)?.find((p) => p.id === id) : undefined;
          const now = new Date().toISOString();
          return { id: id ?? newLocalId(), book: v.book, name: v.name, phone: v.phone, note: v.note ?? null, entries: old?.entries ?? [], createdAt: old?.createdAt ?? now, updatedAt: now };
        },
      );
    },
    onSuccess: (saved) => {
      patchParty(qc, saved);
      if (isOnline()) void qc.invalidateQueries({ queryKey: keys.parties });
    },
  });
}

export function useDeleteParty() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => sendOrQueue({ method: "DELETE", path: `/api/parties/${id}`, label: "Remove a person from the book" }, () => ({ ok: true })).then(() => id),
    onSuccess: (id) => {
      qc.setQueryData<Party[]>(keys.parties, (list) => list?.filter((p) => p.id !== id));
      if (isOnline()) void qc.invalidateQueries({ queryKey: keys.parties });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}

/** Credit or a payment; a payment can also go into an account (money in, or an expense). Resolves to the new entry's id. Needs a connection. */
export function useAddPartyEntry() {
  const qc = useQueryClient();
  const invalidate = useInvalidateMoney();
  return useMutation({
    mutationFn: async ({ party, input }: { party: Party; input: PartyEntryInput }): Promise<string> => {
      needOnline("write this down");
      if (isLocalId(party.id)) throw new Error(`${party.name} is still waiting to sync. Try again once you're online.`);
      if (vaultOn()) return sealed.addPartyEntry(await plainData(qc), party, input);
      const saved = await api<Party>(`/api/parties/${party.id}/entries`, { method: "POST", json: input });
      patchParty(qc, saved);
      const had = new Set(party.entries.map((e) => e.id));
      return saved.entries.find((e) => !had.has(e.id))?.id ?? "";
    },
    onSuccess: (_r, { input }) => {
      void Promise.all([qc.invalidateQueries({ queryKey: keys.parties }), input.addTo ? invalidate() : null]);
    },
  });
}

export function useDeletePartyEntry() {
  const qc = useQueryClient();
  const invalidate = useInvalidateMoney();
  return useMutation({
    mutationFn: async ({ id, keepLinked }: { id: string; keepLinked?: boolean }) => {
      needOnline("delete this line");
      const saved = await api<Party>(`/api/party-entries/${id}${keepLinked ? "?keep=1" : ""}`, { method: "DELETE" });
      // Encrypted: the server's copy holds placeholders, so only the line is taken out of what's shown.
      return { id, saved: vaultOn() ? null : saved };
    },
    onSuccess: ({ id, saved }) => {
      qc.setQueryData<Party[]>(keys.parties, (list) => list?.map((p) => (p.id === saved?.id ? saved : { ...p, entries: p.entries.filter((e) => e.id !== id) })));
      void Promise.all([qc.invalidateQueries({ queryKey: keys.parties }), invalidate()]);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}

/* Exports ------------------------------------------------------------- */

/** Everything, as a re-importable backup. Encrypted accounts build it from the decrypted data. */
export async function fetchBackup(): Promise<Backup> {
  if (!vaultOn()) return api<Backup>("/api/backup", { timeoutMs: 90_000 });
  const [data, settings] = await Promise.all([loadPlainData(), api<Settings>("/api/settings")]);
  return local.buildBackup(data, settings);
}

/** Every expense matching the filters (no pages), for CSV/Excel/PDF exports. */
export async function fetchExpenseRows(q: ExpenseQuery): Promise<Expense[]> {
  if (!vaultOn()) return api<Expense[]>(`/api/expenses/export${expenseQueryString(q)}`, { timeoutMs: 90_000 });
  return local.exportExpenses(await loadPlainData(), q);
}

/* Savings (every plan) ------------------------------------------------- */

/* Tax invoices (Totalio Business): made online only, since the number comes from the server. */

export function useInvoices(opts: { enabled?: boolean } = {}) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: keys.invoices,
    queryFn: async () => (vaultOn() ? [...(await plainData(qc)).invoices].sort((a, b) => b.createdAt.localeCompare(a.createdAt)) : api<TaxInvoice[]>("/api/invoices")),
    enabled: opts.enabled ?? true,
  });
}

export function useCreateInvoice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: TaxInvoiceInput) => {
      needOnline("make an invoice");
      return vaultOn() ? sealed.createInvoice(input) : api<TaxInvoice>("/api/invoices", { method: "POST", json: input });
    },
    onSuccess: (saved) => {
      qc.setQueryData<TaxInvoice[]>(keys.invoices, (list) => (list ? [saved, ...list.filter((i) => i.id !== saved.id)] : [saved]));
      void qc.invalidateQueries({ queryKey: keys.invoices });
    },
  });
}

/** Fixes a saved invoice or bill (same number). */
export function useUpdateInvoice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: TaxInvoiceInput }) => {
      needOnline("change this invoice");
      return vaultOn() ? sealed.updateInvoice(id, input) : api<TaxInvoice>(`/api/invoices/${id}`, { method: "PATCH", json: input });
    },
    onSuccess: (saved) => {
      qc.setQueryData<TaxInvoice[]>(keys.invoices, (list) => list?.map((i) => (i.id === saved.id ? saved : i)));
      void qc.invalidateQueries({ queryKey: keys.invoices });
    },
  });
}

export function useDeleteInvoice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      needOnline("delete this invoice");
      await api(`/api/invoices/${id}`, { method: "DELETE" });
      return id;
    },
    onSuccess: (id) => {
      qc.setQueryData<TaxInvoice[]>(keys.invoices, (list) => list?.filter((i) => i.id !== id));
      void qc.invalidateQueries({ queryKey: keys.invoices });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}

export function useSavings(opts: { enabled?: boolean } = {}) {
  const qc = useQueryClient();
  return useQuery({ queryKey: keys.savings, queryFn: async () => (vaultOn() ? (await plainData(qc)).savings : api<Saving[]>("/api/savings")), enabled: opts.enabled ?? true });
}

export function useSaveSaving() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: SavingInput & { id?: string }) => {
      needOnline("save this");
      if (vaultOn()) return sealed.saveSaving({ id, ...input });
      return id ? api<Saving>(`/api/savings/${id}`, { method: "PATCH", json: input }) : api<Saving>("/api/savings", { method: "POST", json: input });
    },
    onSuccess: (saved) => {
      qc.setQueryData<Saving[]>(keys.savings, (list) => (list ? [...list.filter((s) => s.id !== saved.id), saved] : [saved]));
      void qc.invalidateQueries({ queryKey: keys.savings });
    },
  });
}

/** Deleting a Savings also removes its money rows, so the money is back in its accounts. */
export function useDeleteSaving() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => {
      needOnline("delete this");
      return api(`/api/savings/${id}`, { method: "DELETE" }).then(() => id);
    },
    onSuccess: (id) => {
      qc.setQueryData<Saving[]>(keys.savings, (list) => list?.filter((s) => s.id !== id));
      qc.setQueryData<CashEntry[]>(keys.cash, (list) => list?.filter((c) => c.savingId !== id));
      void Promise.all([qc.invalidateQueries({ queryKey: keys.savings }), qc.invalidateQueries({ queryKey: keys.cash })]);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}

/** Put money into a Savings, or take it out (one money row). */
export function useMoveSaving() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ saving, input }: { saving: Saving; input: SavingMoveInput }) => {
      needOnline("move money");
      if (vaultOn()) {
        const before = await plainData(qc);
        const row = await sealed.moveSaving(before, saving, input, qc.getQueryData<Settings>(keys.settings)?.currency ?? "INR");
        // Encrypted: the server can't work out the milestone or withdrawal alert, so this phone does.
        void alertAfterSavingMove(qc, before, saving, row);
        return row;
      }
      return api<CashEntry>(`/api/savings/${saving.id}/move`, { method: "POST", json: input });
    },
    onSuccess: (row) => {
      qc.setQueryData<CashEntry[]>(keys.cash, (list) => (list ? [row, ...list.filter((c) => c.id !== row.id)] : list));
      void qc.invalidateQueries({ queryKey: keys.cash });
    },
  });
}

/** The old "Savings" category: its expenses become money put into this Savings, and the category is deleted. */
export function useImportSavingsCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ saving, categoryId }: { saving: Saving; categoryId: string }) => {
      needOnline("move these entries");
      if (vaultOn()) return sealed.importSavingsCategory(await plainData(qc), saving, categoryId);
      return api<{ moved: number }>(`/api/savings/${saving.id}/import`, { method: "POST", json: { categoryId } });
    },
    // Expenses, categories, budgets and money all change.
    onSuccess: () => void qc.invalidateQueries(),
  });
}
