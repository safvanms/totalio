import "server-only";
import type { Prisma, Saving as Row } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { prisma } from "./db";
import { badRequest, conflict, notFound } from "./http";
import { audit, currencyOf, fmtDay, fmtMoney, quote } from "./audit";
import { assertNotFuture } from "./retention";
import { toDto as cashDto } from "./cash";
import { isEncrypted, needsEncryptedWrite, rowIdSchema, sealedSchema, sealedSummary, WIPED_CASH, WIPED_SAVING } from "./vault-mode";
import { dateKeySchema, hexColor, savingInputSchema, savingMoveSchema } from "@/lib/validation";
import { dateKeyToUTC, utcToDateKey } from "@/lib/dates";
import { roundMoney, toMinor } from "@/lib/money";
import { normalizeSource, sourceLabel } from "@/lib/sources";
import { savedIn, savingRowAmount, savingRowTitle } from "@/lib/savings";
import { ICON_NAMES } from "@/lib/constants";
import type { CashEntry, Saving } from "@/lib/types";

/*
 * Savings (every plan). A Savings holds no amount of its own: what is in it
 * is the sum of its money rows (see src/lib/savings.ts). On encrypted
 * accounts the name, target, monthly amount and note are sealed in the
 * browser, which also seals the money rows (they are ordinary money rows).
 */

export const toSavingDto = (r: Row): Saving => ({
  id: r.id,
  name: r.name,
  icon: r.icon,
  color: r.color,
  target: r.target,
  targetDate: r.targetDate ? utcToDateKey(r.targetDate) : null,
  monthly: r.monthly,
  note: r.note,
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
});

const hasEnc = (v: unknown) => !!v && typeof v === "object" && "enc" in v;

export async function listSavings(userId: string): Promise<Saving[]> {
  const rows = await prisma.saving.findMany({ where: { userId }, orderBy: { createdAt: "asc" } });
  return rows.map(toSavingDto);
}

async function owned(userId: string, id: string) {
  const row = await prisma.saving.findFirst({ where: { id, userId } });
  if (!row) throw notFound("Savings");
  return row;
}

const sealedSavingSchema = z.object({
  id: rowIdSchema,
  enc: sealedSchema,
  icon: z.string().refine((v) => ICON_NAMES.includes(v), "Pick an icon"),
  color: hexColor,
  targetDate: z.union([dateKeySchema, z.null()]).optional(),
});

async function savingData(userId: string, input: unknown) {
  if (await isEncrypted(userId)) {
    if (!hasEnc(input)) throw needsEncryptedWrite();
    const v = sealedSavingSchema.parse(input);
    return { id: v.id, enc: v.enc, icon: v.icon, color: v.color, targetDate: v.targetDate ? dateKeyToUTC(v.targetDate) : null, ...WIPED_SAVING };
  }
  const v = savingInputSchema.parse(input);
  return {
    name: v.name,
    icon: v.icon,
    color: v.color,
    target: v.target === null ? null : roundMoney(v.target),
    targetDate: v.targetDate ? dateKeyToUTC(v.targetDate) : null,
    monthly: v.monthly === null ? null : roundMoney(v.monthly),
    note: v.note ?? null,
  };
}

export async function createSaving(userId: string, input: unknown): Promise<Saving> {
  const s = toSavingDto(await prisma.saving.create({ data: { ...(await savingData(userId, input)), userId } }));
  const sealed = await isEncrypted(userId);
  await audit({ userId, action: "saving.create", entityId: s.id, summary: sealed ? sealedSummary("saving.create") : `Started the Savings ${quote(s.name)}` });
  return s;
}

export async function updateSaving(userId: string, id: string, input: unknown): Promise<Saving> {
  await owned(userId, id);
  const { id: _ignored, ...data } = { id: undefined as string | undefined, ...(await savingData(userId, input)) };
  const s = toSavingDto(await prisma.saving.update({ where: { id }, data }));
  const sealed = await isEncrypted(userId);
  await audit({ userId, action: "saving.update", entityId: id, summary: sealed ? sealedSummary("saving.update") : `Edited the Savings ${quote(s.name)}` });
  return s;
}

/** Deletes the Savings and its money rows: what was in it goes back to the accounts it came from. */
export async function deleteSaving(userId: string, id: string) {
  const before = await owned(userId, id);
  const rows = await prisma.cashEntry.count({ where: { userId, savingId: id } });
  await prisma.saving.delete({ where: { id } });
  const sealed = await isEncrypted(userId);
  await audit({
    userId,
    action: "saving.delete",
    entityId: id,
    summary: sealed ? sealedSummary("saving.delete") : `Deleted the Savings ${quote(before.name)} (${rows} entr${rows === 1 ? "y" : "ies"}, the money went back to its accounts)`,
  });
}

/* Putting money in and taking it out ------------------------------------- */

const sealedMoveSchema = z.object({ id: rowIdSchema, enc: sealedSchema, date: dateKeySchema });

/**
 * One money row: −amount on the account the money leaves ("IN"), or +amount
 * back into an account ("OUT"). Encrypted accounts send it sealed and check
 * the amount on the device.
 */
export async function moveSaving(userId: string, id: string, input: unknown): Promise<CashEntry> {
  const saving = await owned(userId, id);
  const transferId = randomUUID();
  if (await isEncrypted(userId)) {
    if (!hasEnc(input)) throw needsEncryptedWrite();
    const v = sealedMoveSchema.parse(input);
    assertNotFuture(v.date, "The date");
    const day = dateKeyToUTC(v.date);
    const row = await prisma.cashEntry.create({ data: { id: v.id, userId, enc: v.enc, startDate: day, endDate: day, transferId, savingId: id, ...WIPED_CASH } });
    await audit({ userId, action: "saving.move", entityId: id, summary: sealedSummary("saving.move", fmtDay(v.date)) });
    return cashDto(row);
  }
  const v = savingMoveSchema.parse(input);
  assertNotFuture(v.date, "The date");
  const amount = roundMoney(v.amount);
  if (v.direction === "OUT") {
    const rows = await prisma.cashEntry.findMany({ where: { userId, savingId: id }, select: { amount: true, startDate: true, savingId: true } });
    const inIt = savedIn(rows.map((r) => ({ ...r, startDate: utcToDateKey(r.startDate) })), id);
    if (toMinor(amount) > toMinor(inIt)) throw badRequest(`Only ${fmtMoney(inIt, await currencyOf(userId))} is in this Savings.`);
  }
  const src = normalizeSource(v.sourceType, v.bankName);
  const day = dateKeyToUTC(v.date);
  const row = await prisma.cashEntry.create({
    data: {
      userId,
      title: savingRowTitle(v.direction, saving.name),
      amount: savingRowAmount(v.direction, amount),
      startDate: day,
      endDate: day,
      note: v.note ?? null,
      ...src,
      transferId,
      savingId: id,
    },
  });
  const cur = await currencyOf(userId);
  await audit({
    userId,
    action: "saving.move",
    entityId: id,
    summary:
      v.direction === "IN"
        ? `Put ${fmtMoney(amount, cur)} into the Savings ${quote(saving.name)} from ${sourceLabel(src)} · ${fmtDay(v.date)}`
        : `Took ${fmtMoney(amount, cur)} out of the Savings ${quote(saving.name)} into ${sourceLabel(src)} · ${fmtDay(v.date)}`,
  });
  return cashDto(row);
}

/* Moving the old "Savings" expenses -------------------------------------- */

const importSchema = z.object({ categoryId: z.string().min(1).max(64) });
const sealedImportSchema = importSchema.extend({
  legs: z.array(z.object({ id: rowIdSchema, enc: sealedSchema, date: dateKeySchema, expenseId: z.string().min(1).max(64) })).max(5000),
});

/**
 * Turns every expense of a category (the old "Savings" category) into money
 * put into this Savings, on the same day and from the same account, then
 * deletes the category. Nothing changes in the balances; the money only
 * stops counting as spending. Encrypted accounts seal the new rows themselves.
 */
export async function importSavingsCategory(userId: string, id: string, input: unknown): Promise<{ moved: number }> {
  const saving = await owned(userId, id);
  const { categoryId } = importSchema.parse(input);
  const category = await prisma.category.findFirst({ where: { id: categoryId, userId }, include: { dependents: true } });
  if (!category) throw notFound("Category");
  if (category.type !== "NORMAL") throw badRequest("Only a normal category can be moved into Savings.");
  if (category.dependents.length) throw conflict("This category is used in a Grouped category's formula. Remove it from that formula first.");
  const expenses = await prisma.expense.findMany({ where: { userId, categoryId }, select: { id: true, amount: true, expenseDate: true, sourceType: true, bankName: true, particular: true } });

  let legs: Prisma.CashEntryUncheckedCreateInput[];
  if (await isEncrypted(userId)) {
    if (!Array.isArray((input as { legs?: unknown })?.legs)) throw needsEncryptedWrite();
    const v = sealedImportSchema.parse(input);
    const want = new Set(expenses.map((e) => e.id));
    if (v.legs.length !== want.size || v.legs.some((l) => !want.delete(l.expenseId))) {
      throw conflict("The expenses changed meanwhile. Please reload the page and try again.");
    }
    legs = v.legs.map((l) => ({ id: l.id, userId, enc: l.enc, startDate: dateKeyToUTC(l.date), endDate: dateKeyToUTC(l.date), transferId: randomUUID(), savingId: id, ...WIPED_CASH }));
  } else {
    legs = expenses.map((e) => ({
      userId,
      title: savingRowTitle("IN", saving.name),
      amount: -roundMoney(e.amount),
      startDate: e.expenseDate,
      endDate: e.expenseDate,
      note: e.particular ? e.particular.slice(0, 300) : null,
      ...normalizeSource(e.sourceType, e.bankName),
      transferId: randomUUID(),
      savingId: id,
    }));
  }
  await prisma.$transaction([...legs.map((data) => prisma.cashEntry.create({ data })), prisma.category.delete({ where: { id: categoryId } })]);
  const sealed = await isEncrypted(userId);
  await audit({
    userId,
    action: "saving.import",
    entityId: id,
    summary: sealed
      ? sealedSummary("saving.import", `${legs.length} entr${legs.length === 1 ? "y" : "ies"}`)
      : `Moved ${legs.length} expense${legs.length === 1 ? "" : "s"} of the category ${quote(category.name)} into the Savings ${quote(saving.name)} and deleted the category`,
  });
  return { moved: legs.length };
}
