import "server-only";
import type { CashEntry as Row } from "@prisma/client";
import { prisma } from "./db";
import { badRequest, notFound } from "./http";
import { z } from "zod";
import { cashInputSchema, cashTransferSchema, dateKeySchema } from "@/lib/validation";
import { dateKeyToUTC, utcToDateKey } from "@/lib/dates";
import { roundMoney } from "@/lib/money";
import { randomUUID } from "node:crypto";
import type { CashEntry } from "@/lib/types";
import { audit, currencyOf, diff, fmtDay, fmtMoney, quote } from "./audit";
import { assertNotFuture, assertWithinRetention } from "./retention";
import { normalizeSource, planBankChange, sourceKey, sourceLabel } from "@/lib/sources";
import { bankChangeSchema } from "@/lib/validation";
import { isEncrypted, needsEncryptedWrite, rowIdSchema, sealedSchema, sealedSummary, WIPED_CASH, WIPED_EXPENSE } from "./vault-mode";

/* Encrypted accounts: title, amount, note and money source arrive sealed; the period stays readable. */
const sealedCashSchema = z
  .object({ id: rowIdSchema, enc: sealedSchema, startDate: dateKeySchema, endDate: dateKeySchema })
  .refine((v) => v.endDate >= v.startDate, { message: "The end date can't be before the start date", path: ["endDate"] });
const hasEnc = (v: unknown) => !!v && typeof v === "object" && "enc" in v;

function sealedData(input: unknown) {
  if (!hasEnc(input)) throw needsEncryptedWrite();
  const v = sealedCashSchema.parse(input);
  assertWithinRetention(v.endDate, "The end date");
  assertNotFuture(v.startDate, "The start date");
  return { id: v.id, enc: v.enc, startDate: dateKeyToUTC(v.startDate), endDate: dateKeyToUTC(v.endDate), ...WIPED_CASH };
}

const snap = (c: CashEntry) => ({ title: c.title, amount: c.amount, startDate: c.startDate, endDate: c.endDate, note: c.note, source: sourceLabel(c) });
const line = (c: CashEntry, cur: string) =>
  `${quote(c.title)} · ${fmtMoney(c.amount, cur)} · ${sourceLabel(c)} · ${fmtDay(c.startDate)} – ${fmtDay(c.endDate)}`;

export const toDto = (r: Row): CashEntry => ({
  id: r.id,
  title: r.title,
  amount: r.amount,
  startDate: utcToDateKey(r.startDate),
  endDate: utcToDateKey(r.endDate),
  note: r.note,
  ...normalizeSource(r.sourceType, r.bankName),
  transferId: r.transferId ?? null,
  savingId: r.savingId ?? null,
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
});

/** Every "Add money" entry of this user, newest period first. */
export async function listCash(userId: string): Promise<CashEntry[]> {
  const rows = await prisma.cashEntry.findMany({ where: { userId }, orderBy: [{ startDate: "desc" }, { createdAt: "desc" }] });
  return rows.map(toDto);
}

function data(input: unknown) {
  const v = cashInputSchema.parse(input);
  assertWithinRetention(v.endDate, "The end date");
  assertNotFuture(v.startDate, "The start date");
  return {
    title: v.title,
    amount: roundMoney(v.amount),
    startDate: dateKeyToUTC(v.startDate),
    endDate: dateKeyToUTC(v.endDate),
    note: v.note ?? null,
    ...normalizeSource(v.sourceType, v.bankName),
  };
}

export async function createCash(userId: string, input: unknown): Promise<CashEntry> {
  if (await isEncrypted(userId)) {
    const row = toDto(await prisma.cashEntry.create({ data: { ...sealedData(input), userId } }));
    await audit({ userId, action: "cash.create", entityId: row.id, summary: sealedSummary("cash.create", `${fmtDay(row.startDate)} – ${fmtDay(row.endDate)}`) });
    return row;
  }
  const c = toDto(await prisma.cashEntry.create({ data: { ...data(input), userId } }));
  await audit({ userId, action: "cash.create", entityId: c.id, summary: `Added money ${line(c, await currencyOf(userId))}`, details: { after: snap(c) } });
  return c;
}

async function owned(userId: string, id: string): Promise<CashEntry> {
  const row = await prisma.cashEntry.findFirst({ where: { id, userId } });
  if (!row) throw notFound("Cash entry");
  return toDto(row);
}

export async function updateCash(userId: string, id: string, input: unknown): Promise<CashEntry> {
  const before = await owned(userId, id);
  if (before.savingId) throw badRequest("Money moved to or from Savings can't be edited. Delete it and add it again.");
  if (before.transferId) throw badRequest("A transfer can't be edited. Delete it and make a new one.");
  if (await isEncrypted(userId)) {
    const { id: _ignored, ...rest } = sealedData({ ...(input as object), id });
    const row = toDto(await prisma.cashEntry.update({ where: { id }, data: rest }));
    await audit({ userId, action: "cash.update", entityId: id, summary: sealedSummary("cash.update", `${fmtDay(row.startDate)} – ${fmtDay(row.endDate)}`) });
    return row;
  }
  const after = toDto(await prisma.cashEntry.update({ where: { id }, data: data(input) }));
  const changes = diff(snap(before), snap(after));
  if (changes.length) {
    await audit({
      userId,
      action: "cash.update",
      entityId: id,
      summary: `Edited money ${quote(after.title)}: ${changes.map((c) => c.field).join(", ")} (now ${line(after, await currencyOf(userId))})`,
      details: { before: snap(before), after: snap(after), changes },
    });
  }
  return after;
}

export async function deleteCash(userId: string, id: string) {
  const before = await owned(userId, id);
  if (before.transferId) {
    // Both halves of a transfer go together, so the accounts stay in balance.
    await prisma.cashEntry.deleteMany({ where: { userId, transferId: before.transferId } });
    if (await isEncrypted(userId)) {
      await audit({ userId, action: "cash.delete", entityId: id, summary: sealedSummary("cash.delete", "a transfer") });
      return;
    }
    await audit({
      userId,
      action: "cash.delete",
      entityId: id,
      summary: `Deleted a transfer of ${fmtMoney(Math.abs(before.amount), await currencyOf(userId))} · ${fmtDay(before.startDate)}`,
      details: { before: snap(before) },
    });
    return;
  }
  await prisma.cashEntry.delete({ where: { id } });
  if (await isEncrypted(userId)) {
    await audit({ userId, action: "cash.delete", entityId: id, summary: sealedSummary("cash.delete") });
    return;
  }
  await audit({ userId, action: "cash.delete", entityId: id, summary: `Deleted money ${line(before, await currencyOf(userId))}`, details: { before: snap(before) } });
}

/* Transfers between accounts (contra entries) ---------------------------- */

/**
 * A transfer only counts inside a period that money was added for, so its day
 * must fall in the period of some (non-transfer) money entry.
 */
async function assertInPeriod(userId: string, date: string) {
  const day = dateKeyToUTC(date);
  const covering = await prisma.cashEntry.count({ where: { userId, transferId: null, startDate: { lte: day }, endDate: { gte: day } } });
  if (!covering) throw badRequest("Add money for this period first: a transfer moves money that's already in your accounts.");
}

const sealedTransferSchema = z.object({
  date: dateKeySchema,
  /** The half the money leaves, then the half it arrives in */
  legs: z.tuple([z.object({ id: rowIdSchema, enc: sealedSchema }), z.object({ id: rowIdSchema, enc: sealedSchema })]),
});

/**
 * Moves money from one account to another: two linked rows on the same day,
 * `−amount` for the account it leaves and `+amount` for the one it arrives in.
 * Encrypted accounts send both halves sealed (amounts and accounts hidden).
 */
export async function createTransfer(userId: string, input: unknown): Promise<CashEntry[]> {
  const transferId = randomUUID();
  if (await isEncrypted(userId)) {
    if (!hasEnc((input as { legs?: unknown[] })?.legs?.[0])) throw needsEncryptedWrite();
    const v = sealedTransferSchema.parse(input);
    assertWithinRetention(v.date, "The date");
    assertNotFuture(v.date, "The date");
    await assertInPeriod(userId, v.date);
    const day = dateKeyToUTC(v.date);
    const rows = await prisma.$transaction(
      v.legs.map((l) => prisma.cashEntry.create({ data: { id: l.id, userId, enc: l.enc, startDate: day, endDate: day, transferId, ...WIPED_CASH } })),
    );
    await audit({ userId, action: "cash.transfer", entityId: rows[1].id, summary: sealedSummary("cash.transfer", fmtDay(v.date)) });
    return rows.map(toDto);
  }
  const v = cashTransferSchema.parse(input);
  assertWithinRetention(v.date, "The date");
  assertNotFuture(v.date, "The date");
  await assertInPeriod(userId, v.date);
  const from = normalizeSource(v.fromType, v.fromBank);
  const to = normalizeSource(v.toType, v.toBank);
  const amount = roundMoney(v.amount);
  const day = dateKeyToUTC(v.date);
  const common = { userId, startDate: day, endDate: day, note: v.note ?? null, transferId };
  const rows = await prisma.$transaction([
    prisma.cashEntry.create({ data: { ...common, title: `Transfer to ${sourceLabel(to)}`, amount: -amount, ...from } }),
    prisma.cashEntry.create({ data: { ...common, title: `Transfer from ${sourceLabel(from)}`, amount, ...to } }),
  ]);
  const cur = await currencyOf(userId);
  await audit({
    userId,
    action: "cash.transfer",
    entityId: rows[1].id,
    summary: `Moved ${fmtMoney(amount, cur)} from ${sourceLabel(from)} to ${sourceLabel(to)} · ${fmtDay(v.date)}`,
    details: { after: { amount, from: sourceLabel(from), to: sourceLabel(to), date: v.date, note: v.note ?? null } },
  });
  return rows.map(toDto);
}

/* Renaming or deleting a bank ---------------------------------------------- */

const sealedBankChangeSchema = z.object({
  action: z.enum(["rename", "delete"]),
  cash: z.array(z.object({ id: rowIdSchema, enc: sealedSchema })).max(5000),
  expenses: z.array(z.object({ id: rowIdSchema, enc: sealedSchema })).max(20000),
  deleteCash: z.array(rowIdSchema).max(5000),
});

export type BankChangeResult = { cash: number; expenses: number; deleted: number };

/**
 * Renames a bank (every money entry, transfer and expense that uses it) or
 * deletes it (its money and transfers go; its expenses become cash in hand).
 * Encrypted accounts work out the changes in the browser (planBankChange) and
 * send the re-sealed rows.
 */
export async function changeBank(userId: string, input: unknown): Promise<BankChangeResult> {
  if (await isEncrypted(userId)) {
    if (!Array.isArray((input as { cash?: unknown })?.cash)) throw needsEncryptedWrite();
    const v = sealedBankChangeSchema.parse(input);
    const cashIds = [...new Set([...v.cash.map((c) => c.id), ...v.deleteCash])];
    const [ownCash, ownExpenses] = await Promise.all([
      prisma.cashEntry.findMany({ where: { userId, id: { in: cashIds } }, select: { id: true, transferId: true } }),
      prisma.expense.count({ where: { userId, id: { in: v.expenses.map((e) => e.id) } } }),
    ]);
    if (ownCash.length !== cashIds.length || ownExpenses !== new Set(v.expenses.map((e) => e.id)).size) throw notFound("Entry");
    // Both halves of a transfer go together, so the accounts stay in balance.
    const gone = new Set(v.deleteCash);
    const transferIds = ownCash.filter((c) => gone.has(c.id) && c.transferId).map((c) => c.transferId as string);
    await prisma.$transaction([
      ...v.cash.map((c) => prisma.cashEntry.update({ where: { id: c.id }, data: { enc: c.enc, ...WIPED_CASH } })),
      ...v.expenses.map((e) => prisma.expense.update({ where: { id: e.id }, data: { enc: e.enc, ...WIPED_EXPENSE } })),
      prisma.cashEntry.deleteMany({ where: { userId, OR: [{ id: { in: v.deleteCash } }, { transferId: { in: transferIds } }] } }),
    ]);
    await audit({ userId, action: `cash.bank-${v.action}`, summary: sealedSummary(`cash.bank-${v.action}`) });
    return { cash: v.cash.length, expenses: v.expenses.length, deleted: v.deleteCash.length };
  }

  const v = bankChangeSchema.parse(input);
  const from = normalizeSource("BANK", v.bankName);
  const [cash, expenses] = await Promise.all([
    prisma.cashEntry.findMany({ where: { userId }, select: { id: true, title: true, amount: true, sourceType: true, bankName: true, transferId: true } }),
    prisma.expense.findMany({ where: { userId, sourceType: "BANK" }, select: { id: true, sourceType: true, bankName: true } }),
  ]);
  const change = v.action === "rename" ? { kind: "rename" as const, to: normalizeSource("BANK", v.newName) } : { kind: "delete" as const };
  const plan = planBankChange(sourceKey(from), change, cash, expenses);
  if (!plan.cash.length && !plan.deleteCash.length && !plan.expenses.length) throw notFound("Bank");
  await prisma.$transaction([
    ...plan.cash.map((c) => prisma.cashEntry.update({ where: { id: c.id }, data: { title: c.title, sourceType: c.sourceType, bankName: c.bankName } })),
    prisma.expense.updateMany({ where: { userId, id: { in: plan.expenses } }, data: plan.expenseSource }),
    prisma.cashEntry.deleteMany({ where: { userId, id: { in: plan.deleteCash } } }),
  ]);
  const entries = plan.cash.length + plan.deleteCash.length;
  const counts = `${entries} money entr${entries === 1 ? "y" : "ies"}, ${plan.expenses.length} expense${plan.expenses.length === 1 ? "" : "s"}`;
  await audit({
    userId,
    action: `cash.bank-${v.action}`,
    summary:
      change.kind === "rename"
        ? `Renamed the bank ${quote(sourceLabel(from))} to ${quote(sourceLabel(change.to))} (${counts})`
        : `Deleted the bank ${quote(sourceLabel(from))}: removed its money and transfers, moved its expenses to Cash in hand (${counts})`,
  });
  return { cash: plan.cash.length, expenses: plan.expenses.length, deleted: plan.deleteCash.length };
}
