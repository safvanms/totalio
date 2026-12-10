import "server-only";
import type { Budget as Row } from "@prisma/client";
import { z } from "zod";
import { prisma } from "./db";
import { badRequest, conflict, notFound } from "./http";
import { budgetInputSchema, dateKeySchema } from "@/lib/validation";
import { dateKeyToUTC, utcToDateKey } from "@/lib/dates";
import { roundMoney } from "@/lib/money";
import type { Budget } from "@/lib/types";
import { audit, currencyOf, diff, fmtDay, fmtMoney, quote } from "./audit";
import { isEncrypted, needsEncryptedWrite, rowIdSchema, sealedSchema, sealedSummary, WIPED_BUDGET } from "./vault-mode";

/*
 * Monthly budgets (Budgets page). One per normal category plus an optional
 * overall budget (categoryId null) that every expense counts toward. All the
 * analysis (pro-rating, pace, history, advice) runs in the browser from the
 * expense points, so it works the same for end-to-end encrypted accounts,
 * where the amount and note arrive sealed and the server only sees the
 * category link, start date, alert level and rollover switch.
 */

export const toBudgetDto = (r: Row): Budget => ({
  id: r.id,
  categoryId: r.categoryId,
  amount: r.amount,
  startDate: utcToDateKey(r.startDate),
  alertAt: r.alertAt,
  rollover: r.rollover,
  note: r.note,
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
});

const categoryIdSchema = z
  .union([z.string().min(1).max(64), z.null()])
  .optional()
  .transform((v) => (!v || v === "all" ? null : v));

const sealedBudgetSchema = z.object({
  id: rowIdSchema,
  enc: sealedSchema,
  categoryId: categoryIdSchema,
  startDate: dateKeySchema,
  alertAt: z.coerce.number().int().min(50).max(100).optional().default(80),
  rollover: z.boolean().optional().default(false),
});
const hasEnc = (v: unknown) => !!v && typeof v === "object" && "enc" in v;

/** The category must be the user's own normal category; only one budget per category (and one overall). */
async function checkTarget(userId: string, categoryId: string | null, exceptId?: string): Promise<string> {
  let label = "All spending";
  if (categoryId) {
    const cat = await prisma.category.findFirst({ where: { id: categoryId, userId }, select: { type: true, name: true, enc: true } });
    if (!cat) throw notFound("Category");
    if (cat.type !== "NORMAL") throw badRequest("Budgets can be set on normal categories only.");
    label = cat.enc ? "a category" : cat.name;
  }
  const clash = await prisma.budget.findFirst({ where: { userId, categoryId, ...(exceptId ? { id: { not: exceptId } } : {}) }, select: { id: true } });
  if (clash) throw conflict(categoryId ? "This category already has a budget. Edit that one instead." : "You already have an overall budget. Edit that one instead.");
  return label;
}

function plainData(input: unknown) {
  const v = budgetInputSchema.parse(input);
  return {
    categoryId: v.categoryId,
    amount: roundMoney(v.amount),
    startDate: dateKeyToUTC(v.startDate),
    alertAt: v.alertAt,
    rollover: v.rollover,
    note: v.note ?? null,
  };
}

function sealedData(input: unknown) {
  if (!hasEnc(input)) throw needsEncryptedWrite();
  const v = sealedBudgetSchema.parse(input);
  return { id: v.id, enc: v.enc, categoryId: v.categoryId, startDate: dateKeyToUTC(v.startDate), alertAt: v.alertAt, rollover: v.rollover, ...WIPED_BUDGET };
}

const snap = (b: Budget) => ({ amount: b.amount, startDate: b.startDate, alertAt: b.alertAt, rollover: b.rollover, note: b.note });

export async function listBudgets(userId: string): Promise<Budget[]> {
  const rows = await prisma.budget.findMany({ where: { userId }, orderBy: { createdAt: "asc" } });
  return rows.map(toBudgetDto);
}

async function owned(userId: string, id: string): Promise<Budget> {
  const row = await prisma.budget.findFirst({ where: { id, userId } });
  if (!row) throw notFound("Budget");
  return toBudgetDto(row);
}

export async function createBudget(userId: string, input: unknown): Promise<Budget> {
  if (await isEncrypted(userId)) {
    const d = sealedData(input);
    await checkTarget(userId, d.categoryId);
    const row = toBudgetDto(await prisma.budget.create({ data: { ...d, userId } }));
    await audit({ userId, action: "budget.create", entityId: row.id, summary: sealedSummary("budget.create", `from ${fmtDay(row.startDate)}`) });
    return row;
  }
  const d = plainData(input);
  const label = await checkTarget(userId, d.categoryId);
  const b = toBudgetDto(await prisma.budget.create({ data: { ...d, userId } }));
  await audit({
    userId,
    action: "budget.create",
    entityId: b.id,
    summary: `Set a monthly budget of ${fmtMoney(b.amount, await currencyOf(userId))} for ${quote(label)} from ${fmtDay(b.startDate)}`,
    details: { after: snap(b) },
  });
  return b;
}

export async function updateBudget(userId: string, id: string, input: unknown): Promise<Budget> {
  const before = await owned(userId, id);
  if (await isEncrypted(userId)) {
    const { id: _ignored, ...d } = sealedData({ ...(input as object), id });
    await checkTarget(userId, d.categoryId, id);
    const row = toBudgetDto(await prisma.budget.update({ where: { id }, data: d }));
    await audit({ userId, action: "budget.update", entityId: id, summary: sealedSummary("budget.update") });
    return row;
  }
  const d = plainData(input);
  const label = await checkTarget(userId, d.categoryId, id);
  const after = toBudgetDto(await prisma.budget.update({ where: { id }, data: d }));
  const changes = diff(snap(before), snap(after));
  if (changes.length) {
    await audit({
      userId,
      action: "budget.update",
      entityId: id,
      summary: `Edited the budget for ${quote(label)}: ${changes.map((c) => c.field).join(", ")}`,
      details: { before: snap(before), after: snap(after), changes },
    });
  }
  return after;
}

export async function deleteBudget(userId: string, id: string) {
  const before = await owned(userId, id);
  await prisma.budget.delete({ where: { id } });
  if (await isEncrypted(userId)) {
    await audit({ userId, action: "budget.delete", entityId: id, summary: sealedSummary("budget.delete") });
    return;
  }
  await audit({
    userId,
    action: "budget.delete",
    entityId: id,
    summary: `Deleted a monthly budget of ${fmtMoney(before.amount, await currencyOf(userId))}`,
    details: { before: snap(before) },
  });
}
