import "server-only";
import { cache } from "react";
import { z } from "zod";
import { prisma } from "./db";
import { HttpError } from "./http";

/*
 * Shared by every data module: is this account end-to-end encrypted, the
 * shapes encrypted writes arrive in, and the placeholders kept in the plain
 * columns of encrypted rows. Kept apart from vault.ts so data modules can
 * import it without import cycles.
 */

/** True once the account owner has set up encryption (Totalio Business). One lookup per request. */
export const isEncrypted = cache(async (userId: string): Promise<boolean> => {
  const v = await prisma.vault.findUnique({ where: { userId }, select: { id: true } });
  return !!v;
});

/** "v1.<iv>.<ciphertext>" as made by src/lib/vault/crypto.ts */
export const sealedSchema = z
  .string()
  .max(20_000, "Encrypted value is too large")
  .regex(/^v1\.[A-Za-z0-9+/=]+\.[A-Za-z0-9+/=]+$/, "Invalid encrypted value");

/** Row ids chosen by the browser for encrypted rows (or existing cuid ids). */
export const rowIdSchema = z.string().regex(/^[a-z0-9]{20,40}$/, "Invalid id");

/* What stays in the plain columns once a row is encrypted. */
export const WIPED_EXPENSE = { particular: "", amount: 0, description: null, notes: null, sourceType: "CASH", bankName: null } as const;
export const WIPED_CATEGORY = { name: "", description: null } as const;
export const WIPED_CASH = { title: "", amount: 0, note: null, sourceType: "CASH", bankName: null } as const;
export const WIPED_LOAN = { person: "", amount: 0, repaid: 0, note: null, settled: false } as const;
export const WIPED_BUDGET = { amount: 0, note: null } as const;
export const WIPED_EMI = { name: "", amount: 0, note: null, sourceType: "CASH", bankName: null } as const;
export const WIPED_PARTY = { name: "", phone: null, note: null } as const;
export const WIPED_PARTY_ENTRY = { amount: 0, note: null } as const;
export const WIPED_SAVING = { name: "", target: null, monthly: null, note: null } as const;

/** Old browser tabs (from before encryption was turned on) still send plain values. */
export const needsEncryptedWrite = () =>
  new HttpError(409, "This account is now end-to-end encrypted. Please reload the page and try again.", { vault: "reload" });

const LABELS: Record<string, string> = {
  "expense.create": "Added an expense",
  "expense.update": "Edited an expense",
  "expense.delete": "Deleted expenses",
  "category.create": "Created a category",
  "category.update": "Edited a category",
  "category.delete": "Deleted a category",
  "cash.create": "Added money",
  "cash.update": "Edited a money entry",
  "cash.delete": "Deleted a money entry",
  "cash.transfer": "Moved money between accounts",
  "cash.bank-rename": "Renamed a bank account",
  "cash.bank-delete": "Deleted a bank account",
  "cash.loan-create": "Added a borrow/lend entry",
  "cash.loan-update": "Edited a borrow/lend entry",
  "cash.loan-delete": "Deleted a borrow/lend entry",
  "budget.create": "Set a budget",
  "budget.update": "Edited a budget",
  "budget.delete": "Deleted a budget",
  "emi.create": "Added an EMI or bill",
  "emi.update": "Edited an EMI or bill",
  "emi.delete": "Deleted an EMI or bill",
  "emi.pay": "Marked an EMI or bill paid",
  "emi.unpay": "Undid an EMI or bill payment",
  "party.create": "Added a person to the Credit Book",
  "party.update": "Edited a person in the Credit Book",
  "party.delete": "Deleted a person from the Credit Book",
  "party.entry-create": "Added a Credit Book entry",
  "party.entry-update": "Edited a Credit Book entry",
  "party.entry-delete": "Deleted a Credit Book entry",
  "saving.create": "Started a Savings",
  "saving.update": "Edited a Savings",
  "saving.delete": "Deleted a Savings",
  "saving.move": "Moved money into or out of Savings",
  "saving.import": "Moved the old Savings expenses into Savings",
  "invoice.create": "Made a tax invoice",
  "invoice.update": "Changed a tax invoice",
  "invoice.delete": "Deleted a tax invoice",
  "data.export": "Exported expenses",
  "data.restore": "Restored a data file (replaced all data)",
  "data.merge": "Imported a data file",
};

/** Audit-log line for an encrypted account: what happened and when, never names or amounts. */
export function sealedSummary(action: string, extra?: string) {
  return `${LABELS[action] ?? action}${extra ? ` · ${extra}` : ""} · details end-to-end encrypted`;
}

/** Areas whose old audit lines held names and amounts (scrubbed when encryption is turned on). */
export const SEALED_AUDIT_AREAS = ["expense", "category", "cash", "budget", "emi", "party", "saving", "invoice"];
