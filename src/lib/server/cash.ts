import "server-only";
import type { CashEntry as Row } from "@prisma/client";
import { prisma } from "./db";
import { notFound } from "./http";
import { cashInputSchema } from "@/lib/validation";
import { dateKeyToUTC, utcToDateKey } from "@/lib/dates";
import { roundMoney } from "@/lib/money";
import type { CashEntry } from "@/lib/types";

const toDto = (r: Row): CashEntry => ({
  id: r.id,
  title: r.title,
  amount: r.amount,
  startDate: utcToDateKey(r.startDate),
  endDate: utcToDateKey(r.endDate),
  note: r.note,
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
  return {
    title: v.title,
    amount: roundMoney(v.amount),
    startDate: dateKeyToUTC(v.startDate),
    endDate: dateKeyToUTC(v.endDate),
    note: v.note ?? null,
  };
}

export async function createCash(userId: string, input: unknown): Promise<CashEntry> {
  return toDto(await prisma.cashEntry.create({ data: { ...data(input), userId } }));
}

async function owned(userId: string, id: string) {
  const row = await prisma.cashEntry.findFirst({ where: { id, userId }, select: { id: true } });
  if (!row) throw notFound("Cash entry");
}

export async function updateCash(userId: string, id: string, input: unknown): Promise<CashEntry> {
  await owned(userId, id);
  return toDto(await prisma.cashEntry.update({ where: { id }, data: data(input) }));
}

export async function deleteCash(userId: string, id: string) {
  await owned(userId, id);
  await prisma.cashEntry.delete({ where: { id } });
}
