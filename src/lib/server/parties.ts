import "server-only";
import type { Party as Row, PartyEntry as EntryRow } from "@prisma/client";
import { z } from "zod";
import { prisma } from "./db";
import { badRequest, HttpError, notFound } from "./http";
import { audit, currencyOf, fmtDay, fmtMoney, quote } from "./audit";
import { tierAt } from "./billing";
import type { SessionUser } from "./auth";
import { assertNotFuture } from "./retention";
import { createCash, deleteCash } from "./cash";
import { createExpenses, deleteExpenses } from "./expenses";
import { isEncrypted, needsEncryptedWrite, rowIdSchema, sealedSchema, sealedSummary, WIPED_PARTY, WIPED_PARTY_ENTRY } from "./vault-mode";
import { dateKeySchema, partyEntryInputSchema, partyInputSchema } from "@/lib/validation";
import { dateKeyToUTC, utcToDateKey } from "@/lib/dates";
import { roundMoney } from "@/lib/money";
import { periodEndFor } from "@/lib/cash";
import { BOOK_WORDS, duplicateMessage, duplicateParty } from "@/lib/party";
import type { Party, PartyEntry } from "@/lib/types";

/*
 * Credit Book (Totalio Business): people who owe the business
 * (customers buying on credit) and people the business owes (suppliers).
 * Each person has a running account of credit and payments. A payment can
 * also be added to an account: money received (To collect) or an expense
 * (To pay). On encrypted accounts names, phones, amounts and notes are
 * sealed in the browser, which also makes those account rows itself.
 */

/** Business only (the admin looking inside an account is never blocked). */
export async function assertBusiness(user: Pick<SessionUser, "id" | "viaAdmin">) {
  if (user.viaAdmin) return;
  if ((await tierAt(user.id)) !== "business") {
    throw new HttpError(403, "The Credit Book is part of Totalio Business.", { plan: "business" });
  }
}

export const toEntryDto = (e: EntryRow): PartyEntry => ({
  id: e.id,
  partyId: e.partyId,
  kind: e.kind === "PAYMENT" ? "PAYMENT" : "CREDIT",
  amount: e.amount,
  date: utcToDateKey(e.date),
  note: e.note,
  cashEntryId: e.cashEntryId,
  expenseId: e.expenseId,
  createdAt: e.createdAt.toISOString(),
  updatedAt: e.updatedAt.toISOString(),
});

export const toPartyDto = (p: Row & { entries?: EntryRow[] }): Party => ({
  id: p.id,
  book: p.book === "OUT" ? "OUT" : "IN",
  name: p.name,
  phone: p.phone,
  note: p.note,
  entries: (p.entries ?? []).map(toEntryDto).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt)),
  createdAt: p.createdAt.toISOString(),
  updatedAt: p.updatedAt.toISOString(),
});

const withEntries = { entries: true } as const;
const hasEnc = (v: unknown) => !!v && typeof v === "object" && "enc" in v;

export async function listParties(userId: string): Promise<Party[]> {
  const rows = await prisma.party.findMany({ where: { userId }, include: withEntries, orderBy: { createdAt: "asc" } });
  return rows.map(toPartyDto);
}

async function ownedParty(userId: string, id: string): Promise<Party> {
  const row = await prisma.party.findFirst({ where: { id, userId }, include: withEntries });
  if (!row) throw notFound("Person");
  return toPartyDto(row);
}

/* People -------------------------------------------------------------------- */

const sealedPartySchema = z.object({ id: rowIdSchema, enc: sealedSchema, book: z.enum(["IN", "OUT"]) });

async function partyData(userId: string, input: unknown) {
  if (await isEncrypted(userId)) {
    if (!hasEnc(input)) throw needsEncryptedWrite();
    const v = sealedPartySchema.parse(input);
    return { id: v.id, enc: v.enc, book: v.book, ...WIPED_PARTY };
  }
  const v = partyInputSchema.parse(input);
  // The phone number is the person's id within a book (encrypted accounts check this on the device).
  const id = input && typeof input === "object" && "id" in input ? String((input as { id?: unknown }).id ?? "") : null;
  const sameBook = await prisma.party.findMany({ where: { userId, book: v.book }, select: { id: true, book: true, name: true, phone: true } });
  const found = duplicateParty(sameBook as Pick<Party, "id" | "book" | "name" | "phone">[], { id, book: v.book, name: v.name, phone: v.phone });
  return { book: v.book, name: v.name, phone: v.phone ?? null, note: v.note ?? null, dup: found ? duplicateMessage(found, v.book) : null };
}

export async function createParty(userId: string, input: unknown): Promise<Party> {
  const { dup, ...data } = { dup: null as string | null, ...(await partyData(userId, input)) };
  if (dup) throw badRequest(dup);
  const p = toPartyDto(await prisma.party.create({ data: { ...data, userId }, include: withEntries }));
  const sealed = await isEncrypted(userId);
  await audit({ userId, action: "party.create", entityId: p.id, summary: sealed ? sealedSummary("party.create") : `Added ${BOOK_WORDS[p.book].role} ${quote(p.name)} to the Credit Book` });
  return p;
}

export async function updateParty(userId: string, id: string, input: unknown): Promise<Party> {
  const before = await ownedParty(userId, id);
  const { dup, id: _ignored, ...data } = { dup: null as string | null, id: undefined as string | undefined, ...(await partyData(userId, { ...(input as object), id })) };
  if (dup) throw badRequest(dup);
  if (data.book !== before.book) throw badRequest("A customer can't be changed into a supplier, or a supplier into a customer.");
  const p = toPartyDto(await prisma.party.update({ where: { id }, data, include: withEntries }));
  const sealed = await isEncrypted(userId);
  await audit({ userId, action: "party.update", entityId: id, summary: sealed ? sealedSummary("party.update") : `Edited ${BOOK_WORDS[p.book].role} ${quote(p.name)} in the Credit Book` });
  return p;
}

/** Removes the person and their entries. Money already added to accounts stays there. */
export async function deleteParty(userId: string, id: string) {
  const before = await ownedParty(userId, id);
  await prisma.party.delete({ where: { id } });
  const sealed = await isEncrypted(userId);
  await audit({ userId, action: "party.delete", entityId: id, summary: sealed ? sealedSummary("party.delete") : `Deleted ${BOOK_WORDS[before.book].role} ${quote(before.name)} from the Credit Book (${before.entries.length} entries)` });
}

/* Entries ------------------------------------------------------------------- */

const sealedEntrySchema = z.object({
  id: rowIdSchema,
  enc: sealedSchema,
  kind: z.enum(["CREDIT", "PAYMENT"]),
  date: dateKeySchema,
  cashEntryId: z.string().min(1).max(64).optional().nullable(),
  expenseId: z.string().min(1).max(64).optional().nullable(),
});

async function linkedIds(userId: string, cashEntryId?: string | null, expenseId?: string | null) {
  if (cashEntryId && !(await prisma.cashEntry.findFirst({ where: { id: cashEntryId, userId }, select: { id: true } }))) throw badRequest("The money entry for this payment was not found.");
  if (expenseId && !(await prisma.expense.findFirst({ where: { id: expenseId, userId }, select: { id: true } }))) throw badRequest("The expense for this payment was not found.");
  return { cashEntryId: cashEntryId ?? null, expenseId: expenseId ?? null };
}

export async function addPartyEntry(userId: string, partyId: string, input: unknown): Promise<Party> {
  const party = await ownedParty(userId, partyId);
  const words = BOOK_WORDS[party.book];

  if (await isEncrypted(userId)) {
    if (!hasEnc(input)) throw needsEncryptedWrite();
    const v = sealedEntrySchema.parse(input);
    assertNotFuture(v.date, "The date");
    if (v.kind === "CREDIT" && (v.cashEntryId || v.expenseId)) throw badRequest("Only payments can be added to an account.");
    const links = await linkedIds(userId, v.cashEntryId, v.expenseId);
    await prisma.partyEntry.create({ data: { id: v.id, enc: v.enc, kind: v.kind, date: dateKeyToUTC(v.date), userId, partyId, ...links, ...WIPED_PARTY_ENTRY } });
    await audit({ userId, action: "party.entry-create", entityId: partyId, summary: sealedSummary("party.entry-create", fmtDay(v.date)) });
    return ownedParty(userId, partyId);
  }

  const v = partyEntryInputSchema.parse(input);
  assertNotFuture(v.date, "The date");
  const amount = roundMoney(v.amount);
  let cashEntryId: string | null = null;
  let expenseId: string | null = null;
  if (v.addTo && v.kind === "PAYMENT") {
    if (party.book === "IN") {
      // Money received: joins the Account page period covering that date.
      const cash = await prisma.cashEntry.findMany({ where: { userId }, select: { id: true, title: true, amount: true, startDate: true, endDate: true, transferId: true } });
      const entries = cash.map((c) => ({ ...c, startDate: utcToDateKey(c.startDate), endDate: utcToDateKey(c.endDate) }));
      const c = await createCash(userId, {
        title: `Payment from ${party.name}`.slice(0, 60),
        amount,
        startDate: v.date,
        endDate: periodEndFor(entries, v.date),
        note: v.note,
        sourceType: v.addTo.sourceType,
        bankName: v.addTo.bankName,
      });
      cashEntryId = c.id;
    } else {
      if (!v.addTo.categoryId) throw badRequest("Pick the ledger to record this payment in.");
      const [ex] = await createExpenses(userId, {
        categoryId: v.addTo.categoryId,
        particular: `Paid ${party.name}`.slice(0, 120),
        amount,
        expenseDate: v.date,
        sourceType: v.addTo.sourceType,
        bankName: v.addTo.bankName,
        notes: v.note,
        description: null,
      });
      expenseId = ex.id;
    }
  }
  try {
    await prisma.partyEntry.create({ data: { userId, partyId, kind: v.kind, amount, date: dateKeyToUTC(v.date), note: v.note ?? null, cashEntryId, expenseId } });
  } catch (err) {
    if (cashEntryId) await deleteCash(userId, cashEntryId).catch(() => {});
    if (expenseId) await deleteExpenses(userId, [expenseId]).catch(() => {});
    throw err;
  }
  const cur = await currencyOf(userId);
  await audit({
    userId,
    action: "party.entry-create",
    entityId: partyId,
    summary: `${quote(party.name)} (${words.role}): ${words.kinds[v.kind].label} ${fmtMoney(amount, cur)} on ${fmtDay(v.date)}${cashEntryId ? " · added to money in" : expenseId ? " · recorded as an expense" : ""}`,
  });
  return ownedParty(userId, partyId);
}

/** Deletes one entry, and what it added to an account (when `removeLinked`). */
export async function deletePartyEntry(userId: string, entryId: string, removeLinked = true): Promise<Party> {
  const e = await prisma.partyEntry.findFirst({ where: { id: entryId, userId }, include: { party: true } });
  if (!e) throw notFound("Entry");
  await prisma.partyEntry.delete({ where: { id: e.id } });
  if (removeLinked && e.cashEntryId) await deleteCash(userId, e.cashEntryId).catch(() => {});
  if (removeLinked && e.expenseId) await deleteExpenses(userId, [e.expenseId]).catch(() => {});
  const sealed = await isEncrypted(userId);
  await audit({
    userId,
    action: "party.entry-delete",
    entityId: e.partyId,
    summary: sealed ? sealedSummary("party.entry-delete") : `Deleted an entry of ${quote(e.party.name)}: ${fmtMoney(e.amount, await currencyOf(userId))} on ${fmtDay(utcToDateKey(e.date))}`,
  });
  return ownedParty(userId, e.partyId);
}
