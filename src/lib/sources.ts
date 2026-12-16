/*
 * Money sources
 *
 * Every "Add money" entry and every expense has a source: cash in hand, or a
 * bank (optionally named, e.g. "SBI"). Rows created before sources existed
 * are cash in hand, which is also the default everywhere.
 *
 * Banks are matched by name, ignoring case and extra spaces, so "sbi" and
 * "SBI " are the same account.
 */

export type SourceType = "CASH" | "BANK";

export interface MoneySource {
  sourceType: SourceType;
  /** Only for banks; null = an unnamed bank */
  bankName: string | null;
}

export interface SourceOption extends MoneySource {
  /** Stable identity: "cash" or "bank:<lower-case name>" */
  key: string;
  label: string;
}

/** Any row with a source (DB rows store sourceType as a plain string). */
export type SourceLike = { sourceType?: string | null; bankName?: string | null };

export const CASH_SOURCE: MoneySource = { sourceType: "CASH", bankName: null };
export const CASH_KEY = "cash";

const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();

/** Anything not explicitly a bank is cash in hand (old rows, missing values). */
export function normalizeSource(sourceType?: string | null, bankName?: string | null): MoneySource {
  if (sourceType !== "BANK") return CASH_SOURCE;
  const name = clean(bankName);
  return { sourceType: "BANK", bankName: name || null };
}

export function sourceKey(s: SourceLike | null | undefined): string {
  const n = normalizeSource(s?.sourceType, s?.bankName);
  return n.sourceType === "CASH" ? CASH_KEY : `bank:${(n.bankName ?? "").toLowerCase()}`;
}

export function sourceLabel(s: SourceLike | null | undefined): string {
  const n = normalizeSource(s?.sourceType, s?.bankName);
  return n.sourceType === "CASH" ? "Cash in hand" : n.bankName || "Bank";
}

export function toOption(s: SourceLike | null | undefined): SourceOption {
  const n = normalizeSource(s?.sourceType, s?.bankName);
  return { ...n, key: sourceKey(n), label: sourceLabel(n) };
}

/** The distinct sources used by these rows: cash in hand first, then banks A–Z. */
export function distinctSources(rows: SourceLike[]): SourceOption[] {
  const map = new Map<string, SourceOption>();
  for (const r of rows) {
    const o = toOption(r);
    if (!map.has(o.key)) map.set(o.key, o);
  }
  return [...map.values()].sort((a, b) =>
    a.key === CASH_KEY ? -1 : b.key === CASH_KEY ? 1 : a.label.localeCompare(b.label, undefined, { sensitivity: "base" }),
  );
}

/** Suggestions for the bank name field. */
export const BANK_SUGGESTIONS = ["SBI", "HDFC", "ICICI", "Axis", "Federal Bank", "Kotak", "Canara", "Union Bank"];

/* Renaming or deleting a bank ------------------------------------------------
 * A bank isn't stored on its own: it exists because entries carry its name.
 * So renaming or deleting one means changing every row that uses it. This
 * works out those changes; the server applies them for plain accounts, the
 * browser seals and sends them for encrypted ones. */

export type BankChange = { kind: "rename"; to: MoneySource } | { kind: "delete" };

type PlanCashRow = SourceLike & { id: string; title: string; amount: number; transferId?: string | null };
type PlanExpenseRow = SourceLike & { id: string };

export interface BankPlan {
  /** Money rows to keep, with their new source (and title, for transfers) */
  cash: { id: string; title: string; sourceType: SourceType; bankName: string | null }[];
  /** Money rows to remove (both halves of a transfer go together) */
  deleteCash: string[];
  /** Expenses paid from the bank, moved to `expenseSource` */
  expenses: string[];
  expenseSource: MoneySource;
}

export const transferTitle = (amount: number, other: SourceLike) =>
  amount < 0 ? `Transfer to ${sourceLabel(other)}` : `Transfer from ${sourceLabel(other)}`;

/**
 * Rename: every row of the bank moves to the new name (an existing bank's
 * name merges the two). Delete: its money and transfers are removed and the
 * expenses paid from it count as cash in hand, so no spending is lost.
 */
export function planBankChange(fromKey: string, change: BankChange, cash: PlanCashRow[], expenses: PlanExpenseRow[]): BankPlan {
  if (!fromKey.startsWith("bank:")) throw new Error("Only a bank can be renamed or deleted.");
  const target = change.kind === "rename" ? normalizeSource(change.to.sourceType, change.to.bankName) : CASH_SOURCE;
  const hit = (r: SourceLike) => sourceKey(r) === fromKey;
  const plan: BankPlan = { cash: [], deleteCash: [], expenses: expenses.filter(hit).map((e) => e.id), expenseSource: target };

  const transfers = new Map<string, PlanCashRow[]>();
  for (const r of cash) {
    if (r.transferId) {
      transfers.set(r.transferId, [...(transfers.get(r.transferId) ?? []), r]);
    } else if (hit(r)) {
      if (change.kind === "delete") plan.deleteCash.push(r.id);
      else plan.cash.push({ id: r.id, title: r.title, ...target });
    }
  }

  for (const legs of transfers.values()) {
    if (!legs.some(hit)) continue;
    if (change.kind === "delete") {
      plan.deleteCash.push(...legs.map((l) => l.id));
      continue;
    }
    const next = legs.map((l) => (hit(l) ? target : normalizeSource(l.sourceType, l.bankName)));
    // Merged into the account on the other side: the transfer moves nothing any more.
    if (legs.length === 2 && sourceKey(next[0]) === sourceKey(next[1])) {
      plan.deleteCash.push(...legs.map((l) => l.id));
      continue;
    }
    legs.forEach((l, i) => {
      const title = legs.length === 2 ? transferTitle(l.amount, next[1 - i]) : l.title;
      plan.cash.push({ id: l.id, title, ...next[i] });
    });
  }
  return plan;
}
