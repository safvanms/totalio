/*
 * Writes for end-to-end encrypted accounts. Each takes the same input the
 * plain API takes, validates it with the same schemas, seals the private
 * fields and sends only what the server may see. The returned objects are the
 * plain values (what the app expects back), not the placeholders the server holds.
 */
import { api, ApiRequestError } from "@/lib/api-client";
import { bankChangeSchema, budgetInputSchema, cashInputSchema, cashTransferSchema, categoryInputSchema, categoryUpdateSchema, emiInputSchema, emiPaySchema, expenseInputSchema, loanInputSchema, partyEntryInputSchema, partyInputSchema } from "@/lib/validation";
import type { EmiInput, EmiPayInput, PartyEntryInput, PartyInput, SavingInput, SavingMoveInput } from "@/lib/validation";
import { savingInputSchema, savingMoveSchema } from "@/lib/validation";
import { savedIn, savingRowAmount, savingRowTitle } from "@/lib/savings";
import { formatMoney } from "@/lib/money";
import { emiExpenseTitle } from "@/lib/emi";
import { periodEndFor } from "@/lib/cash";
import type { BankChangeInput, BudgetInput, CashInput, CashTransferInput, CategoryInput, ExpenseInput, LoanInput } from "@/lib/validation";
import type { Budget, CashEntry, Category, Emi, Expense, LoanEntry, Party, Saving } from "@/lib/types";
import { evaluateFormula, resolveAll, type FormulaToken } from "@/lib/formula";
import { normalizeSource, planBankChange, sourceKey, sourceLabel, type BankChange } from "@/lib/sources";
import { requireKey } from "@/stores/vault-store";
import { taxInvoiceInputSchema, type TaxInvoice, type TaxInvoiceInput } from "@/lib/tax-invoice";
import { newRecordId } from "./crypto";
import {
  cashSecret,
  categorySecret,
  expenseSecret,
  sealCash,
  sealCategory,
  sealExpense,
  sealLoan,
  sealBudget,
  withLoanTotals,
  emiSecret,
  partySecret,
  partyEntrySecret,
  sealEmi,
  sealParty,
  sealPartyEntry,
  savingSecret,
  sealSaving,
  invoiceSecret,
  sealInvoice,
  type PlainData,
} from "./records";
import { categoriesWithTotals } from "./local";

/** The server can't see names, so duplicates are caught here (same message as the server). */
function assertUniqueName(data: PlainData, name: string, exceptId?: string) {
  const clash = data.categories.find((c) => c.id !== exceptId && c.name.trim().toLowerCase() === name.trim().toLowerCase());
  if (clash) throw new ApiRequestError(409, `A category named "${clash.name}" already exists.`);
}

/** The server can't see amounts, so a divisor that totals 0 is caught here. */
function assertNoDivisionByZero(data: PlainData, targetId: string, tokens: FormulaToken[] | null | undefined) {
  if (!tokens?.length) return;
  const cats = categoriesWithTotals(data);
  const nodes = cats
    .filter((c) => c.id !== targetId)
    .map((c) => ({ id: c.id, type: c.type, formula: c.formula }))
    .concat([{ id: targetId, type: "CALCULATED" as const, formula: tokens }]);
  const values = resolveAll(nodes, new Map(cats.filter((c) => c.type === "NORMAL").map((c) => [c.id, c.total])));
  const res = evaluateFormula(tokens, (id) => values.get(id)?.value ?? null);
  if (!res.ok && res.reason === "division-by-zero") {
    throw new ApiRequestError(400, "Division by zero: the divisor currently totals 0. Add expenses to it or change the formula.", {
      tokenIndex: res.tokenIndex,
    });
  }
}

/* Categories ----------------------------------------------------------- */

export async function createCategory(data: PlainData, input: CategoryInput): Promise<Category> {
  const key = requireKey();
  const v = categoryInputSchema.parse(input);
  assertUniqueName(data, v.name);
  const id = newRecordId();
  if (v.type === "CALCULATED") assertNoDivisionByZero(data, id, v.formula as FormulaToken[] | null);
  const secret = categorySecret({ name: v.name, description: v.description });
  const saved = await api<Category>("/api/categories", {
    method: "POST",
    json: { id, enc: await sealCategory(key, id, secret), color: v.color, icon: v.icon, type: v.type, formula: v.formula ?? null },
  });
  return { ...saved, ...secret };
}

export async function updateCategory(data: PlainData, id: string, input: Partial<CategoryInput>): Promise<Category> {
  const key = requireKey();
  const current = data.categories.find((c) => c.id === id);
  if (!current) throw new ApiRequestError(404, "Category not found");
  const v = categoryUpdateSchema.parse(input);
  if (v.name !== undefined) assertUniqueName(data, v.name, id);
  const type = v.type ?? current.type;
  if (type === "CALCULATED" && v.formula !== undefined) assertNoDivisionByZero(data, id, v.formula as FormulaToken[] | null);
  const secret = categorySecret({ name: v.name ?? current.name, description: "description" in input ? (v.description ?? null) : current.description });
  // Optional text fields come back as null when left out, so only send what the caller gave.
  const { name: _n, description: _d, ...parsed } = v;
  const visible = Object.fromEntries(Object.entries(parsed).filter(([k]) => k in input));
  const saved = await api<Category>(`/api/categories/${id}`, { method: "PATCH", json: { ...visible, enc: await sealCategory(key, id, secret) } });
  return { ...saved, ...secret };
}

/* Expenses ------------------------------------------------------------- */

export async function createExpenses(rows: ExpenseInput[]): Promise<Expense[]> {
  const key = requireKey();
  const list = await Promise.all(
    rows.map(async (row) => {
      const v = expenseInputSchema.parse(row);
      const id = newRecordId();
      const secret = expenseSecret({ ...v, description: v.description, notes: v.notes, ...normalizeSource(v.sourceType, v.bankName) });
      return { id, secret, body: { id, categoryId: v.categoryId, expenseDate: v.expenseDate, enc: await sealExpense(key, id, secret) } };
    }),
  );
  const saved = await api<Expense[]>("/api/expenses", {
    method: "POST",
    json: list.length === 1 ? list[0].body : { expenses: list.map((l) => l.body) },
  });
  const byId = new Map(list.map((l) => [l.id, l.secret]));
  return saved.map((e) => ({ ...e, ...byId.get(e.id) }));
}

export async function updateExpense(data: PlainData, id: string, input: Partial<ExpenseInput>): Promise<Expense> {
  const key = requireKey();
  const current = data.expenses.find((e) => e.id === id);
  if (!current) throw new ApiRequestError(404, "Expense not found");
  const v = expenseInputSchema.partial().parse(input);
  const source = v.sourceType !== undefined ? normalizeSource(v.sourceType, v.bankName) : { sourceType: current.sourceType, bankName: current.bankName };
  const secret = expenseSecret({
    particular: v.particular ?? current.particular,
    amount: v.amount ?? current.amount,
    // Left-out optional text parses as null: keep the current value unless the caller gave one.
    description: "description" in input ? (v.description ?? null) : current.description,
    notes: "notes" in input ? (v.notes ?? null) : current.notes,
    ...source,
  });
  const saved = await api<Expense>(`/api/expenses/${id}`, {
    method: "PATCH",
    json: { categoryId: v.categoryId, expenseDate: v.expenseDate, enc: await sealExpense(key, id, secret) },
  });
  return { ...saved, ...secret };
}

/* Money and borrow/lend -------------------------------------------------- */

export async function saveCash({ id, ...input }: CashInput & { id?: string }): Promise<CashEntry> {
  const key = requireKey();
  const v = cashInputSchema.parse(input);
  const rowId = id ?? newRecordId();
  const secret = { title: v.title, amount: v.amount, note: v.note ?? null, ...normalizeSource(v.sourceType, v.bankName) };
  const body = { id: rowId, startDate: v.startDate, endDate: v.endDate, enc: await sealCash(key, rowId, secret) };
  const saved = id
    ? await api<CashEntry>(`/api/cash/${id}`, { method: "PATCH", json: body })
    : await api<CashEntry>("/api/cash", { method: "POST", json: body });
  return { ...saved, ...secret };
}

/** A transfer between accounts: both halves sealed in the browser (see createTransfer on the server). */
export async function transferCash(input: CashTransferInput): Promise<CashEntry[]> {
  const key = requireKey();
  const v = cashTransferSchema.parse(input);
  const from = normalizeSource(v.fromType, v.fromBank);
  const to = normalizeSource(v.toType, v.toBank);
  const note = v.note ?? null;
  const secrets = [
    { title: `Transfer to ${sourceLabel(to)}`, amount: -v.amount, note, ...from },
    { title: `Transfer from ${sourceLabel(from)}`, amount: v.amount, note, ...to },
  ];
  const ids = [newRecordId(), newRecordId()];
  const legs = await Promise.all(ids.map(async (id, i) => ({ id, enc: await sealCash(key, id, secrets[i]) })));
  const saved = await api<CashEntry[]>("/api/cash/transfer", { method: "POST", json: { date: v.date, legs } });
  return saved.map((row) => ({ ...row, ...secrets[ids.indexOf(row.id)] }));
}

export async function saveLoan({ id, ...input }: LoanInput & { id?: string }): Promise<LoanEntry> {
  const key = requireKey();
  const v = loanInputSchema.parse(input);
  const rowId = id ?? newRecordId();
  const secret = { person: v.person, amount: v.amount, repaid: v.repaid, note: v.note ?? null };
  const body = { id: rowId, type: v.type, loanDate: v.loanDate, dueDate: v.dueDate, enc: await sealLoan(key, rowId, secret) };
  const saved = id
    ? await api<LoanEntry>(`/api/loans/${id}`, { method: "PATCH", json: body })
    : await api<LoanEntry>("/api/loans", { method: "POST", json: body });
  return withLoanTotals({ ...saved, ...secret });
}

/* Budgets ------------------------------------------------------------------ */

export async function saveBudget({ id, ...input }: BudgetInput & { id?: string }): Promise<Budget> {
  const key = requireKey();
  const v = budgetInputSchema.parse(input);
  const rowId = id ?? newRecordId();
  const secret = { amount: v.amount, note: v.note ?? null };
  const body = { id: rowId, categoryId: v.categoryId, startDate: v.startDate, alertAt: v.alertAt, rollover: v.rollover, enc: await sealBudget(key, rowId, secret) };
  const saved = id
    ? await api<Budget>(`/api/budgets/${id}`, { method: "PATCH", json: body })
    : await api<Budget>("/api/budgets", { method: "POST", json: body });
  return { ...saved, ...secret };
}

/* Renaming or deleting a bank ------------------------------------------------ */

/** The server can't see bank names, so the changes are worked out here and every touched row is re-sealed. */
export async function changeBank(data: PlainData, input: BankChangeInput): Promise<{ cash: number; expenses: number; deleted: number }> {
  const key = requireKey();
  const v = bankChangeSchema.parse(input);
  const change: BankChange = v.action === "rename" ? { kind: "rename", to: normalizeSource("BANK", v.newName) } : { kind: "delete" };
  const plan = planBankChange(sourceKey(normalizeSource("BANK", v.bankName)), change, data.cash, data.expenses);
  if (!plan.cash.length && !plan.deleteCash.length && !plan.expenses.length) throw new ApiRequestError(404, "Bank not found");
  const cashById = new Map(data.cash.map((c) => [c.id, c]));
  const expenseById = new Map(data.expenses.map((e) => [e.id, e]));
  const cash = await Promise.all(
    plan.cash.map(async (p) => {
      const c = cashById.get(p.id)!;
      return { id: p.id, enc: await sealCash(key, p.id, cashSecret({ ...c, title: p.title, sourceType: p.sourceType, bankName: p.bankName })) };
    }),
  );
  const expenses = await Promise.all(
    plan.expenses.map(async (id) => ({ id, enc: await sealExpense(key, id, expenseSecret({ ...expenseById.get(id)!, ...plan.expenseSource })) })),
  );
  return api("/api/cash/bank", { method: "POST", json: { action: v.action, cash, expenses, deleteCash: plan.deleteCash } });
}

/* EMIs & bills ---------------------------------------------------------------- */

export async function saveEmi({ id, ...input }: EmiInput & { id?: string }): Promise<Emi> {
  const key = requireKey();
  const v = emiInputSchema.parse(input);
  const rowId = id ?? newRecordId();
  const secret = emiSecret({ name: v.name, amount: v.amount, note: v.note ?? null, sourceType: v.sourceType, bankName: v.bankName ?? null });
  const body = {
    id: rowId,
    kind: v.kind,
    startMonth: v.startMonth,
    endMonth: v.endMonth,
    dueDay: v.dueDay,
    remindDays: v.remindDays,
    categoryId: v.categoryId,
    closed: v.closed,
    enc: await sealEmi(key, rowId, secret),
  };
  const saved = id ? await api<Emi>(`/api/emis/${id}`, { method: "PATCH", json: body }) : await api<Emi>("/api/emis", { method: "POST", json: body });
  return { ...saved, ...secret };
}

/** The server can't see amounts, so the expense is sealed and added here first, then linked to the payment. */
export async function payEmi(emi: Emi, input: EmiPayInput): Promise<Emi> {
  const v = emiPaySchema.parse(input);
  let expenseId: string | null = null;
  if (v.record) {
    const categoryId = v.categoryId ?? emi.categoryId;
    if (!categoryId) throw new ApiRequestError(400, "Pick where to record it.");
    const [ex] = await createExpenses([
      { categoryId, particular: emiExpenseTitle(emi, v.month), amount: v.amount ?? emi.amount, expenseDate: v.paidOn, sourceType: v.sourceType, bankName: v.bankName },
    ]);
    expenseId = ex.id;
  }
  try {
    const saved = await api<Emi>(`/api/emis/${emi.id}/pay`, { method: "POST", json: { month: v.month, paidOn: v.paidOn, record: false, expenseId } });
    return { ...saved, ...emiSecret(emi) };
  } catch (e) {
    if (expenseId) await api("/api/expenses", { method: "DELETE", json: { ids: [expenseId] } }).catch(() => {});
    throw e;
  }
}

/* Credit Book ----------------------------------------------------- */

export async function saveParty({ id, ...input }: PartyInput & { id?: string }): Promise<Party> {
  const key = requireKey();
  const v = partyInputSchema.parse(input);
  const rowId = id ?? newRecordId();
  const secret = partySecret({ name: v.name, phone: v.phone ?? null, note: v.note ?? null });
  const body = { id: rowId, book: v.book, enc: await sealParty(key, rowId, secret) };
  const saved = id ? await api<Party>(`/api/parties/${id}`, { method: "PATCH", json: body }) : await api<Party>("/api/parties", { method: "POST", json: body });
  return { ...saved, ...secret };
}

/**
 * A payment added to an account is made here first (sealed): money received
 * for "To collect", an expense for "To pay". Then the entry is sealed and linked.
 */
export async function addPartyEntry(data: PlainData, party: Pick<Party, "id" | "book" | "name">, input: PartyEntryInput): Promise<string> {
  const key = requireKey();
  const v = partyEntryInputSchema.parse(input);
  let cashEntryId: string | null = null;
  let expenseId: string | null = null;
  if (v.addTo && v.kind === "PAYMENT") {
    if (party.book === "IN") {
      const c = await saveCash({
        title: `Payment from ${party.name}`.slice(0, 60),
        amount: v.amount,
        startDate: v.date,
        endDate: periodEndFor(data.cash, v.date),
        note: v.note,
        sourceType: v.addTo.sourceType,
        bankName: v.addTo.bankName,
      });
      cashEntryId = c.id;
    } else {
      if (!v.addTo.categoryId) throw new ApiRequestError(400, "Pick the ledger to record this payment in.");
      const [ex] = await createExpenses([
        { categoryId: v.addTo.categoryId, particular: `Paid ${party.name}`.slice(0, 120), amount: v.amount, expenseDate: v.date, sourceType: v.addTo.sourceType, bankName: v.addTo.bankName, notes: v.note },
      ]);
      expenseId = ex.id;
    }
  }
  const rowId = newRecordId();
  try {
    await api(`/api/parties/${party.id}/entries`, {
      method: "POST",
      json: { id: rowId, kind: v.kind, date: v.date, cashEntryId, expenseId, enc: await sealPartyEntry(key, rowId, partyEntrySecret({ amount: v.amount, note: v.note ?? null })) },
    });
    return rowId;
  } catch (e) {
    if (cashEntryId) await api(`/api/cash/${cashEntryId}`, { method: "DELETE" }).catch(() => {});
    if (expenseId) await api("/api/expenses", { method: "DELETE", json: { ids: [expenseId] } }).catch(() => {});
    throw e;
  }
}

/* Savings --------------------------------------------------------------- */

export async function saveSaving({ id, ...input }: SavingInput & { id?: string }): Promise<Saving> {
  const key = requireKey();
  const v = savingInputSchema.parse(input);
  const rowId = id ?? newRecordId();
  const secret = savingSecret({ name: v.name, target: v.target, monthly: v.monthly, note: v.note ?? null });
  const body = { id: rowId, icon: v.icon, color: v.color, targetDate: v.targetDate, enc: await sealSaving(key, rowId, secret) };
  const saved = id ? await api<Saving>(`/api/savings/${id}`, { method: "PATCH", json: body }) : await api<Saving>("/api/savings", { method: "POST", json: body });
  return { ...saved, ...secret };
}

/** Money into (or out of) a Savings: one sealed money row. The server can't see amounts, so what's in it is checked here. */
export async function moveSaving(data: PlainData, saving: Pick<Saving, "id" | "name">, input: SavingMoveInput, currency: string): Promise<CashEntry> {
  const key = requireKey();
  const v = savingMoveSchema.parse(input);
  if (v.direction === "OUT") {
    const inIt = savedIn(data.cash, saving.id);
    if (Math.round(v.amount * 100) > Math.round(inIt * 100)) throw new ApiRequestError(400, `Only ${formatMoney(inIt, currency)} is in this Savings.`);
  }
  const rowId = newRecordId();
  const secret = { title: savingRowTitle(v.direction, saving.name), amount: savingRowAmount(v.direction, v.amount), note: v.note ?? null, ...normalizeSource(v.sourceType, v.bankName) };
  const saved = await api<CashEntry>(`/api/savings/${saving.id}/move`, { method: "POST", json: { id: rowId, date: v.date, enc: await sealCash(key, rowId, secret) } });
  return { ...saved, ...secret };
}

/** The old "Savings" category's expenses become money put into this Savings (sealed here), then the category goes. */
export async function importSavingsCategory(data: PlainData, saving: Pick<Saving, "id" | "name">, categoryId: string): Promise<{ moved: number }> {
  const key = requireKey();
  const expenses = data.expenses.filter((e) => e.categoryId === categoryId);
  const legs = await Promise.all(
    expenses.map(async (e) => {
      const id = newRecordId();
      const secret = { title: savingRowTitle("IN", saving.name), amount: -e.amount, note: e.particular ? e.particular.slice(0, 300) : null, ...normalizeSource(e.sourceType, e.bankName) };
      return { id, date: e.expenseDate, expenseId: e.id, enc: await sealCash(key, id, secret) };
    }),
  );
  return api<{ moved: number }>(`/api/savings/${saving.id}/import`, { method: "POST", json: { categoryId, legs } });
}

/* Tax invoices ------------------------------------------------------------ */

/** The customer, items and amounts are sealed as one value; the server gives the number. */
export async function createInvoice(input: TaxInvoiceInput): Promise<TaxInvoice> {
  const key = requireKey();
  const { date, kind, ...rest } = taxInvoiceInputSchema.parse(input);
  const secret = invoiceSecret(rest);
  const id = newRecordId();
  const saved = await api<TaxInvoice>("/api/invoices", { method: "POST", json: { id, date, kind, enc: await sealInvoice(key, id, secret) } });
  return { ...saved, ...secret };
}

/** Fixes a saved invoice or bill: sealed again under the same id; the server keeps its number. */
export async function updateInvoice(id: string, input: TaxInvoiceInput): Promise<TaxInvoice> {
  const key = requireKey();
  const { date, kind: _kind, ...rest } = taxInvoiceInputSchema.parse(input);
  const secret = invoiceSecret(rest);
  const saved = await api<TaxInvoice>(`/api/invoices/${id}`, { method: "PATCH", json: { date, enc: await sealInvoice(key, id, secret) } });
  return { ...saved, ...secret };
}
