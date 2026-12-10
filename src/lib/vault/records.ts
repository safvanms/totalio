/*
 * What is encrypted for each kind of row, and turning the server's rows back
 * into normal app objects. Structural fields stay readable for the server so it
 * can keep each account consistent: ids, which ledger an entry belongs to,
 * dates (for the 13-month retention and date filters), category codes,
 * colours, icons, type and formula structure, and borrowed/lent type.
 */
import type { Budget, CashEntry, Category, Expense, LoanEntry } from "@/lib/types";
import { fromMinor, toMinor } from "@/lib/money";
import { normalizeSource, type SourceType } from "@/lib/sources";
import { decryptRecord, encryptRecord, isSealed, type RecordKind } from "./crypto";

export interface ExpenseSecret {
  particular: string;
  amount: number;
  description: string | null;
  notes: string | null;
  sourceType: SourceType;
  bankName: string | null;
}
export interface CategorySecret {
  name: string;
  description: string | null;
}
export interface CashSecret {
  title: string;
  amount: number;
  note: string | null;
  sourceType: SourceType;
  bankName: string | null;
}
export interface LoanSecret {
  person: string;
  amount: number;
  repaid: number;
  note: string | null;
}
export interface BudgetSecret {
  amount: number;
  note: string | null;
}

/** Rows as /api/vault/data sends them: plain fields (placeholders once encrypted) plus `enc`. */
export type Sealed<T> = T & { enc: string | null };
export interface RawVaultData {
  categories: Sealed<Category>[];
  expenses: Sealed<Expense>[];
  cash: Sealed<CashEntry>[];
  loans: Sealed<LoanEntry>[];
  /** Missing from servers older than the Budgets feature */
  budgets?: Sealed<Budget>[];
}
export interface PlainData {
  categories: Category[];
  expenses: Expense[];
  cash: CashEntry[];
  loans: LoanEntry[];
  budgets: Budget[];
}

export const expenseSecret = (e: Pick<Expense, "particular" | "amount" | "description" | "notes" | "sourceType" | "bankName">): ExpenseSecret => ({
  particular: e.particular,
  amount: e.amount,
  description: e.description ?? null,
  notes: e.notes ?? null,
  ...normalizeSource(e.sourceType, e.bankName),
});
export const categorySecret = (c: Pick<Category, "name" | "description">): CategorySecret => ({ name: c.name, description: c.description ?? null });
export const cashSecret = (c: Pick<CashEntry, "title" | "amount" | "note" | "sourceType" | "bankName">): CashSecret => ({
  title: c.title,
  amount: c.amount,
  note: c.note ?? null,
  ...normalizeSource(c.sourceType, c.bankName),
});
export const loanSecret = (l: Pick<LoanEntry, "person" | "amount" | "repaid" | "note">): LoanSecret => ({
  person: l.person,
  amount: l.amount,
  repaid: l.repaid,
  note: l.note ?? null,
});

export const sealExpense = (key: CryptoKey, id: string, s: ExpenseSecret) => encryptRecord(key, "expense", id, s);
export const sealCategory = (key: CryptoKey, id: string, s: CategorySecret) => encryptRecord(key, "category", id, s);
export const sealCash = (key: CryptoKey, id: string, s: CashSecret) => encryptRecord(key, "cash", id, s);
export const sealLoan = (key: CryptoKey, id: string, s: LoanSecret) => encryptRecord(key, "loan", id, s);
export const budgetSecret = (b: Pick<Budget, "amount" | "note">): BudgetSecret => ({ amount: b.amount, note: b.note ?? null });
export const sealBudget = (key: CryptoKey, id: string, s: BudgetSecret) => encryptRecord(key, "budget", id, s);

/** Outstanding / settled, worked out the same way the server does for plain rows. */
export function withLoanTotals(l: LoanEntry): LoanEntry {
  const outstanding = fromMinor(Math.max(0, toMinor(l.amount) - toMinor(l.repaid)));
  return { ...l, outstanding, settled: outstanding === 0 };
}

async function open<T>(key: CryptoKey, kind: RecordKind, row: { id: string; enc: string | null }): Promise<T | null> {
  if (!row.enc) return null;
  if (!isSealed(row.enc)) throw new Error("Damaged encrypted row");
  return decryptRecord<T>(key, kind, row.id, row.enc);
}

/** Rows not encrypted yet (while the first encryption runs) are used as they are. */
export async function decryptAll(key: CryptoKey, raw: RawVaultData): Promise<PlainData> {
  const strip = <T extends { enc: string | null }>({ enc: _enc, ...rest }: T) => rest;
  const [categories, expenses, cash, loans, budgets] = await Promise.all([
    Promise.all(raw.categories.map(async (c) => ({ ...strip(c), ...(await open<CategorySecret>(key, "category", c)) }) as Category)),
    Promise.all(raw.expenses.map(async (e) => ({ ...strip(e), ...(await open<ExpenseSecret>(key, "expense", e)) }) as Expense)),
    Promise.all(raw.cash.map(async (c) => ({ ...strip(c), ...(await open<CashSecret>(key, "cash", c)) }) as CashEntry)),
    Promise.all(
      raw.loans.map(async (l) => {
        const s = await open<LoanSecret>(key, "loan", l);
        return s ? withLoanTotals({ ...strip(l), ...s } as LoanEntry) : (strip(l) as LoanEntry);
      }),
    ),
    Promise.all((raw.budgets ?? []).map(async (b) => ({ ...strip(b), ...(await open<BudgetSecret>(key, "budget", b)) }) as Budget)),
  ]);
  return { categories, expenses, cash, loans, budgets };
}
