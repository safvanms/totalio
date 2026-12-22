import "server-only";
import type { TaxInvoice as Row } from "@prisma/client";
import { z } from "zod";
import { prisma } from "./db";
import { HttpError, notFound } from "./http";
import { audit, quote } from "./audit";
import { tierAt } from "./billing";
import type { SessionUser } from "./auth";
import { nextInvoiceNumber } from "./business-profile";
import { isEncrypted, needsEncryptedWrite, rowIdSchema, sealedSummary } from "./vault-mode";
import { dateKeyToUTC, utcToDateKey } from "@/lib/dates";
import { taxInvoiceInputSchema, taxInvoiceSecretSchema, type TaxInvoice, type TaxInvoiceSecret } from "@/lib/tax-invoice";

/*
 * Tax invoices (Totalio Business). The number comes from the same counter as
 * Credit Book invoices, so no two invoices of an account share one. The
 * customer, items and amounts are one JSON value; on encrypted accounts the
 * browser seals that value and the server keeps only the number and date.
 */

/** A sealed invoice can be larger than other rows (up to 100 items). */
export const sealedInvoiceSchema = z
  .string()
  .max(200_000, "Encrypted value is too large")
  .regex(/^v1\.[A-Za-z0-9+/=]+\.[A-Za-z0-9+/=]+$/, "Invalid encrypted value");

export const WIPED_INVOICE = { data: "{}" } as const;

export async function assertInvoicesAllowed(user: Pick<SessionUser, "id" | "viaAdmin">) {
  if (user.viaAdmin) return;
  if ((await tierAt(user.id)) !== "business") throw new HttpError(403, "Tax invoices are part of Totalio Business.", { plan: "business" });
}

const EMPTY: TaxInvoiceSecret = { customer: { name: "", phone: "", address: "", gstin: "", state: "" }, items: [], received: 0, notes: "" };

function readData(raw: string): TaxInvoiceSecret {
  try {
    const v = taxInvoiceSecretSchema.safeParse(JSON.parse(raw));
    return v.success ? v.data : EMPTY;
  } catch {
    return EMPTY;
  }
}

/** The row as the app sees it. Encrypted rows carry placeholders here; /api/vault/data sends `enc` too. */
export const toInvoiceDto = (r: Row): TaxInvoice => ({
  id: r.id,
  number: r.number,
  date: utcToDateKey(r.date),
  ...readData(r.data),
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
});

export async function listInvoices(userId: string): Promise<TaxInvoice[]> {
  const rows = await prisma.taxInvoice.findMany({ where: { userId }, orderBy: [{ createdAt: "desc" }] });
  return rows.map(toInvoiceDto);
}

const sealedCreateSchema = z.object({
  id: rowIdSchema,
  enc: sealedInvoiceSchema,
  date: taxInvoiceInputSchema.shape.date,
});

const hasEnc = (v: unknown) => !!v && typeof v === "object" && "enc" in v;

export async function createInvoice(userId: string, input: unknown): Promise<TaxInvoice & { enc?: string }> {
  const sealed = await isEncrypted(userId);
  let data: { id?: string; date: Date; data: string; enc: string | null };
  if (sealed) {
    if (!hasEnc(input)) throw needsEncryptedWrite();
    const v = sealedCreateSchema.parse(input);
    data = { id: v.id, date: dateKeyToUTC(v.date), ...WIPED_INVOICE, enc: v.enc };
  } else {
    const { date, ...secret } = taxInvoiceInputSchema.parse(input);
    data = { date: dateKeyToUTC(date), data: JSON.stringify(secret), enc: null };
  }
  // Checked first, so a bad request doesn't use up a number.
  const { number } = await nextInvoiceNumber(userId);
  const row = await prisma.taxInvoice.create({ data: { ...data, number, userId } });
  const dto = toInvoiceDto(row);
  await audit({
    userId,
    action: "invoice.create",
    entityId: row.id,
    summary: sealed ? sealedSummary("invoice.create", number) : `Made tax invoice ${number} for ${quote(dto.customer.name)}`,
  });
  return dto;
}

export async function deleteInvoice(userId: string, id: string) {
  const row = await prisma.taxInvoice.findFirst({ where: { id, userId } });
  if (!row) throw notFound("Invoice");
  await prisma.taxInvoice.delete({ where: { id } });
  const sealed = await isEncrypted(userId);
  await audit({
    userId,
    action: "invoice.delete",
    entityId: id,
    summary: sealed ? sealedSummary("invoice.delete", row.number) : `Deleted tax invoice ${row.number} (${quote(toInvoiceDto(row).customer.name)})`,
  });
}
