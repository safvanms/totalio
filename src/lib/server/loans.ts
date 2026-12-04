import "server-only";
import type { LoanEntry as Row } from "@prisma/client";
import { prisma } from "./db";
import { badRequest, notFound } from "./http";
import { z } from "zod";
import { dateKeySchema, loanInputSchema } from "@/lib/validation";
import { dateKeyToUTC, utcToDateKey } from "@/lib/dates";
import { fromMinor, roundMoney, toMinor } from "@/lib/money";
import type { LoanEntry } from "@/lib/types";
import { audit, currencyOf, diff, fmtDay, fmtMoney, quote } from "./audit";
import { assertNotFuture } from "./retention";
import { isEncrypted, needsEncryptedWrite, rowIdSchema, sealedSchema, sealedSummary, WIPED_LOAN } from "./vault-mode";

/* Encrypted accounts: person, amounts and note arrive sealed; type and dates stay readable. */
const sealedLoanSchema = z.object({
  id: rowIdSchema,
  enc: sealedSchema,
  type: z.enum(["BORROWED", "LENT"]),
  loanDate: dateKeySchema,
  dueDate: z.union([dateKeySchema, z.literal(""), z.null()]).optional(),
});
const hasEnc = (v: unknown) => !!v && typeof v === "object" && "enc" in v;

function sealedData(input: unknown) {
  if (!hasEnc(input)) throw needsEncryptedWrite();
  const v = sealedLoanSchema.parse(input);
  assertNotFuture(v.loanDate, "The date");
  return { id: v.id, enc: v.enc, type: v.type, loanDate: dateKeyToUTC(v.loanDate), dueDate: v.dueDate ? dateKeyToUTC(v.dueDate) : null, ...WIPED_LOAN };
}

/*
 * Borrowing & lending (Account page). Each row is money borrowed from someone
 * (you owe them) or lent to someone (they owe you), with how much has been
 * paid back. These never change cash in hand; they're tracked separately.
 */

const kindWord = (t: string) => (t === "LENT" ? "Lent to" : "Borrowed from");

export const toLoanDto = (r: Row): LoanEntry => {
  const outstanding = fromMinor(Math.max(0, toMinor(r.amount) - toMinor(r.repaid)));
  return {
    id: r.id,
    type: r.type === "LENT" ? "LENT" : "BORROWED",
    person: r.person,
    amount: r.amount,
    repaid: r.repaid,
    outstanding,
    settled: r.settled || outstanding === 0,
    loanDate: utcToDateKey(r.loanDate),
    dueDate: r.dueDate ? utcToDateKey(r.dueDate) : null,
    note: r.note,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
};

const snap = (l: LoanEntry) => ({
  type: l.type,
  person: l.person,
  amount: l.amount,
  repaid: l.repaid,
  date: l.loanDate,
  dueDate: l.dueDate,
  note: l.note,
});
const line = (l: LoanEntry, cur: string) => `${kindWord(l.type)} ${quote(l.person)} · ${fmtMoney(l.amount, cur)} · ${fmtDay(l.loanDate)}`;

/** Open loans first (by date, newest first), settled ones after. */
export async function listLoans(userId: string): Promise<LoanEntry[]> {
  const rows = await prisma.loanEntry.findMany({ where: { userId }, orderBy: [{ loanDate: "desc" }, { createdAt: "desc" }] });
  const list = rows.map(toLoanDto);
  return [...list.filter((l) => !l.settled), ...list.filter((l) => l.settled)];
}

function data(input: unknown) {
  const v = loanInputSchema.parse(input);
  assertNotFuture(v.loanDate, "The date");
  const amount = roundMoney(v.amount);
  const repaid = roundMoney(v.repaid);
  if (toMinor(repaid) > toMinor(amount)) throw badRequest("The amount paid back can't be more than the amount.");
  return {
    type: v.type,
    person: v.person,
    amount,
    repaid,
    settled: toMinor(repaid) >= toMinor(amount),
    loanDate: dateKeyToUTC(v.loanDate),
    dueDate: v.dueDate ? dateKeyToUTC(v.dueDate) : null,
    note: v.note ?? null,
  };
}

async function owned(userId: string, id: string): Promise<LoanEntry> {
  const row = await prisma.loanEntry.findFirst({ where: { id, userId } });
  if (!row) throw notFound("Entry");
  return toLoanDto(row);
}

export async function createLoan(userId: string, input: unknown): Promise<LoanEntry> {
  if (await isEncrypted(userId)) {
    const row = toLoanDto(await prisma.loanEntry.create({ data: { ...sealedData(input), userId } }));
    await audit({ userId, action: "cash.loan-create", entityId: row.id, summary: sealedSummary("cash.loan-create", fmtDay(row.loanDate)) });
    return row;
  }
  const l = toLoanDto(await prisma.loanEntry.create({ data: { ...data(input), userId } }));
  await audit({ userId, action: "cash.loan-create", entityId: l.id, summary: `Added ${line(l, await currencyOf(userId))}`, details: { after: snap(l) } });
  return l;
}

export async function updateLoan(userId: string, id: string, input: unknown): Promise<LoanEntry> {
  const before = await owned(userId, id);
  if (await isEncrypted(userId)) {
    const { id: _ignored, ...rest } = sealedData({ ...(input as object), id });
    const row = toLoanDto(await prisma.loanEntry.update({ where: { id }, data: rest }));
    await audit({ userId, action: "cash.loan-update", entityId: id, summary: sealedSummary("cash.loan-update", fmtDay(row.loanDate)) });
    return row;
  }
  const after = toLoanDto(await prisma.loanEntry.update({ where: { id }, data: data(input) }));
  const changes = diff(snap(before), snap(after));
  if (changes.length) {
    await audit({
      userId,
      action: "cash.loan-update",
      entityId: id,
      summary: `Edited ${line(after, await currencyOf(userId))}: ${changes.map((c) => c.field).join(", ")}${after.settled && !before.settled ? " (settled)" : ""}`,
      details: { before: snap(before), after: snap(after), changes },
    });
  }
  return after;
}

export async function deleteLoan(userId: string, id: string) {
  const before = await owned(userId, id);
  await prisma.loanEntry.delete({ where: { id } });
  if (await isEncrypted(userId)) {
    await audit({ userId, action: "cash.loan-delete", entityId: id, summary: sealedSummary("cash.loan-delete") });
    return;
  }
  await audit({ userId, action: "cash.loan-delete", entityId: id, summary: `Deleted ${line(before, await currencyOf(userId))}`, details: { before: snap(before) } });
}
