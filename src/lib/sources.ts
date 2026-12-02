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
