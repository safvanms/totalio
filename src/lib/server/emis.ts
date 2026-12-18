import "server-only";
import type { Emi as Row, EmiPayment as PayRow } from "@prisma/client";
import { z } from "zod";
import { prisma } from "./db";
import { badRequest, conflict, notFound } from "./http";
import { audit, currencyOf, fmtDay, fmtMoney, quote } from "./audit";
import { assertNotFuture } from "./retention";
import { createExpenses, deleteExpenses } from "./expenses";
import { isEncrypted, needsEncryptedWrite, rowIdSchema, sealedSchema, sealedSummary, WIPED_EMI } from "./vault-mode";
import { emiInputSchema, emiPaySchema, monthKeySchema } from "@/lib/validation";
import { dateKeyToUTC, todayKey, utcToDateKey } from "@/lib/dates";
import { roundMoney } from "@/lib/money";
import { normalizeSource } from "@/lib/sources";
import { emiExpenseTitle, scheduleMonths } from "@/lib/emi";
import type { Emi, EmiPayment } from "@/lib/types";

/*
 * EMIs & monthly bills (all plans). The schedule (months, due day, reminder
 * days) stays readable so reminders work for every account; on encrypted
 * accounts the name, amount, note and account are sealed in the browser.
 * Marking an instalment paid can add the expense in the same step.
 */

export const toPaymentDto = (p: PayRow): EmiPayment => ({
  id: p.id,
  month: p.month,
  paidOn: utcToDateKey(p.paidOn),
  expenseId: p.expenseId,
  createdAt: p.createdAt.toISOString(),
});

export const toEmiDto = (r: Row & { payments?: PayRow[] }): Emi => ({
  id: r.id,
  kind: r.kind === "BILL" ? "BILL" : "EMI",
  name: r.name,
  amount: r.amount,
  startMonth: r.startMonth,
  endMonth: r.kind === "BILL" ? null : r.endMonth,
  dueDay: r.dueDay,
  remindDays: r.remindDays,
  categoryId: r.categoryId,
  ...normalizeSource(r.sourceType, r.bankName),
  note: r.note,
  closedAt: r.closedAt ? r.closedAt.toISOString() : null,
  payments: (r.payments ?? []).map(toPaymentDto).sort((a, b) => a.month.localeCompare(b.month)),
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
});

const word = (kind: string) => (kind === "BILL" ? "bill" : "EMI");

async function assertCategory(userId: string, categoryId: string | null) {
  if (!categoryId) return;
  const c = await prisma.category.findFirst({ where: { id: categoryId, userId }, select: { type: true } });
  if (!c) throw badRequest("The selected ledger/category does not exist.");
  if (c.type === "CALCULATED") throw badRequest("Pick a normal category: expenses can't be added to a calculated one.");
}

/* Encrypted accounts: name, amount, note and account arrive sealed; the schedule stays readable. */
const sealedEmiSchema = z.object({
  id: rowIdSchema,
  enc: sealedSchema,
  kind: z.enum(["EMI", "BILL"]),
  startMonth: monthKeySchema,
  endMonth: z.union([monthKeySchema, z.literal(""), z.null()]).optional(),
  dueDay: z.coerce.number().int().min(1).max(31),
  remindDays: z.coerce.number().int().min(0).max(15),
  categoryId: z.string().min(1).nullable().optional(),
  closed: z.boolean().optional(),
});

function scheduleData(v: { kind: string; startMonth: string; endMonth?: string | null; dueDay: number; remindDays: number; categoryId?: string | null }) {
  const endMonth = v.kind === "BILL" ? null : v.endMonth || null;
  if (v.kind === "EMI" && !endMonth) throw badRequest("How many months are left?");
  if (endMonth && endMonth < v.startMonth) throw badRequest("The last month can't be before the first.");
  return { kind: v.kind, startMonth: v.startMonth, endMonth, dueDay: v.dueDay, remindDays: v.remindDays, categoryId: v.categoryId ?? null };
}

async function writeData(userId: string, input: unknown, before?: Emi) {
  const closedAt = (closed: boolean | undefined) => (closed ? (before?.closedAt ? new Date(before.closedAt) : new Date()) : null);
  if (await isEncrypted(userId)) {
    if (!input || typeof input !== "object" || !("enc" in input)) throw needsEncryptedWrite();
    const v = sealedEmiSchema.parse(input);
    const s = scheduleData(v);
    await assertCategory(userId, s.categoryId);
    return { id: v.id, enc: v.enc, ...s, closedAt: closedAt(v.closed), ...WIPED_EMI };
  }
  const v = emiInputSchema.parse(input);
  const s = scheduleData(v);
  await assertCategory(userId, s.categoryId);
  return {
    ...s,
    name: v.name,
    amount: roundMoney(v.amount),
    note: v.note ?? null,
    ...normalizeSource(v.sourceType, v.bankName),
    closedAt: closedAt(v.closed),
  };
}

const withPayments = { payments: true } as const;

export async function listEmis(userId: string): Promise<Emi[]> {
  const rows = await prisma.emi.findMany({ where: { userId }, include: withPayments, orderBy: [{ closedAt: "asc" }, { dueDay: "asc" }, { createdAt: "asc" }] });
  return rows.map(toEmiDto);
}

async function owned(userId: string, id: string): Promise<Emi> {
  const row = await prisma.emi.findFirst({ where: { id, userId }, include: withPayments });
  if (!row) throw notFound("EMI");
  return toEmiDto(row);
}

const line = (e: Emi, cur: string) => `${word(e.kind)} ${quote(e.name)} · ${fmtMoney(e.amount, cur)} a month · due on day ${e.dueDay}`;

export async function createEmi(userId: string, input: unknown): Promise<Emi> {
  const data = await writeData(userId, input);
  const e = toEmiDto(await prisma.emi.create({ data: { ...data, userId }, include: withPayments }));
  if (await isEncrypted(userId)) await audit({ userId, action: "emi.create", entityId: e.id, summary: sealedSummary("emi.create") });
  else await audit({ userId, action: "emi.create", entityId: e.id, summary: `Added ${line(e, await currencyOf(userId))}` });
  return e;
}

export async function updateEmi(userId: string, id: string, input: unknown): Promise<Emi> {
  const before = await owned(userId, id);
  const { id: _ignored, ...data } = (await writeData(userId, input, before)) as { id?: string } & Record<string, unknown>;
  const e = toEmiDto(await prisma.emi.update({ where: { id }, data, include: withPayments }));
  if (await isEncrypted(userId)) await audit({ userId, action: "emi.update", entityId: id, summary: sealedSummary("emi.update") });
  else await audit({ userId, action: "emi.update", entityId: id, summary: `Edited ${line(e, await currencyOf(userId))}${e.closedAt && !before.closedAt ? " (closed)" : ""}` });
  return e;
}

/** Deleting keeps the expenses already recorded for it. */
export async function deleteEmi(userId: string, id: string) {
  const before = await owned(userId, id);
  await prisma.emi.delete({ where: { id } });
  if (await isEncrypted(userId)) await audit({ userId, action: "emi.delete", entityId: id, summary: sealedSummary("emi.delete") });
  else await audit({ userId, action: "emi.delete", entityId: id, summary: `Deleted ${word(before.kind)} ${quote(before.name)} (its recorded expenses were kept)` });
}

/** Marks one instalment paid, adding its expense when asked. */
export async function payEmi(userId: string, id: string, input: unknown): Promise<Emi> {
  const emi = await owned(userId, id);
  const v = emiPaySchema.parse(input);
  assertNotFuture(v.paidOn, "The payment date");
  if (!scheduleMonths(emi, todayKey(), v.month).includes(v.month) || (emi.endMonth && v.month > emi.endMonth)) throw badRequest("That month isn't part of this schedule.");
  if (emi.payments.some((p) => p.month === v.month)) throw conflict("This month is already marked paid.");
  const sealed = await isEncrypted(userId);

  let expenseId: string | null = null;
  if (v.expenseId) {
    // Encrypted accounts add the (sealed) expense first and send its id.
    const ex = await prisma.expense.findFirst({ where: { id: v.expenseId, userId }, select: { id: true } });
    if (!ex) throw badRequest("The expense for this payment was not found.");
    expenseId = ex.id;
  } else if (v.record) {
    if (sealed) throw needsEncryptedWrite();
    const categoryId = v.categoryId ?? emi.categoryId;
    if (!categoryId) throw badRequest("Pick where to record it.");
    const [ex] = await createExpenses(userId, {
      categoryId,
      particular: emiExpenseTitle(emi, v.month),
      amount: v.amount ?? emi.amount,
      expenseDate: v.paidOn,
      sourceType: v.sourceType,
      bankName: v.bankName,
      notes: null,
      description: null,
    });
    expenseId = ex.id;
  }

  try {
    await prisma.emiPayment.create({ data: { userId, emiId: id, month: v.month, paidOn: dateKeyToUTC(v.paidOn), expenseId } });
  } catch (err) {
    // Two taps at once: keep one payment and remove the extra expense.
    if (expenseId && !v.expenseId) await deleteExpenses(userId, [expenseId]).catch(() => {});
    throw err instanceof Error && /Unique constraint/i.test(err.message) ? conflict("This month is already marked paid.") : err;
  }
  const after = await owned(userId, id);
  await audit({
    userId,
    action: "emi.pay",
    entityId: id,
    summary: sealed ? sealedSummary("emi.pay", v.month) : `Marked ${word(emi.kind)} ${quote(emi.name)} paid for ${v.month} on ${fmtDay(v.paidOn)}${expenseId ? " (expense added)" : ""}`,
  });
  return after;
}

/** Undoes "Paid" for a month; its expense is removed too when `removeExpense`. */
export async function unpayEmi(userId: string, id: string, month: string, removeExpense: boolean): Promise<Emi> {
  const emi = await owned(userId, id);
  const m = monthKeySchema.parse(month);
  const p = await prisma.emiPayment.findFirst({ where: { emiId: id, userId, month: m } });
  if (!p) throw notFound("Payment");
  await prisma.emiPayment.delete({ where: { id: p.id } });
  if (removeExpense && p.expenseId) await deleteExpenses(userId, [p.expenseId]).catch(() => {});
  await audit({
    userId,
    action: "emi.unpay",
    entityId: id,
    summary: (await isEncrypted(userId)) ? sealedSummary("emi.unpay", m) : `Undid the ${m} payment of ${word(emi.kind)} ${quote(emi.name)}`,
  });
  return owned(userId, id);
}

