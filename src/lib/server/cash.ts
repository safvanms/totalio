import "server-only";
import type { CashEntry as Row } from "@prisma/client";
import { prisma } from "./db";
import { notFound } from "./http";
import { cashInputSchema } from "@/lib/validation";
import { dateKeyToUTC, utcToDateKey } from "@/lib/dates";
import { roundMoney } from "@/lib/money";
import type { CashEntry } from "@/lib/types";
import { audit, currencyOf, diff, fmtDay, fmtMoney, quote } from "./audit";
import { assertNotFuture, assertWithinRetention } from "./retention";
import { normalizeSource, sourceLabel } from "@/lib/sources";

const snap = (c: CashEntry) => ({ title: c.title, amount: c.amount, startDate: c.startDate, endDate: c.endDate, note: c.note, source: sourceLabel(c) });
const line = (c: CashEntry, cur: string) =>
  `${quote(c.title)} · ${fmtMoney(c.amount, cur)} · ${sourceLabel(c)} · ${fmtDay(c.startDate)} – ${fmtDay(c.endDate)}`;

const toDto = (r: Row): CashEntry => ({
  id: r.id,
  title: r.title,
  amount: r.amount,
  startDate: utcToDateKey(r.startDate),
  endDate: utcToDateKey(r.endDate),
  note: r.note,
  ...normalizeSource(r.sourceType, r.bankName),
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
  await prisma.cashEntry.delete({ where: { id } });
  await audit({ userId, action: "cash.delete", entityId: id, summary: `Deleted money ${line(before, await currencyOf(userId))}`, details: { before: snap(before) } });
}
