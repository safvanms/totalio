import "server-only";
import { prisma } from "./db";
import { audit } from "./audit";
import { businessProfileSchema, storedBusinessProfileSchema } from "@/lib/validation";
import { formatInvoiceNumber } from "@/lib/party-invoice";
import { BILL_PREFIX } from "@/lib/tax-invoice";
import type { BusinessProfile } from "@/lib/types";

/*
 * Setting.business holds the Credit Book company details as JSON, plus
 * `invoiceSeq`: the last invoice number handed out. Every write is a
 * compare-and-swap on the whole JSON, so two invoices made at the same moment
 * never get the same number, and saving the details never resets the counter.
 */

const TRIES = 40;
const pause = (i: number) => new Promise((r) => setTimeout(r, Math.random() * Math.min(10 + i * 10, 150)));

function parse(raw: string | null | undefined): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(raw ?? "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

const seqOf = (obj: Record<string, unknown>) => (Number.isInteger(obj.invoiceSeq) && (obj.invoiceSeq as number) > 0 ? (obj.invoiceSeq as number) : 0);
/** The last bill number handed out (bills have their own series: BILL-0001, …). */
const billSeqOf = (obj: Record<string, unknown>) => (Number.isInteger(obj.billSeq) && (obj.billSeq as number) > 0 ? (obj.billSeq as number) : 0);

function fieldsOf(obj: Record<string, unknown>): { label: string; value: string }[] {
  const v = storedBusinessProfileSchema.shape.fields.safeParse(obj.fields);
  return v.success ? (v.data ?? []) : [];
}

/** Replaces the JSON with `next(current)`, retrying when someone else wrote it in between. */
async function swap(userId: string, next: (current: Record<string, unknown>) => Record<string, unknown>): Promise<Record<string, unknown>> {
  for (let i = 0; i < TRIES; i++) {
    if (i) await pause(i);
    const row = await prisma.setting.findUnique({ where: { userId }, select: { business: true } });
    const value = next(parse(row?.business));
    const business = JSON.stringify(value);
    if (!row) {
      try {
        await prisma.setting.create({ data: { userId, business } });
        return value;
      } catch {
        continue; // created by another request just now: read it and try again
      }
    }
    const res = await prisma.setting.updateMany({ where: { userId, business: row.business }, data: { business } });
    if (res.count === 1) return value;
  }
  throw new Error("Busy saving, please try again.");
}

/** The Credit Book company details, or null when none are saved yet. */
export async function getBusinessProfile(userId: string): Promise<BusinessProfile | null> {
  const row = await prisma.setting.findUnique({ where: { userId }, select: { business: true } });
  if (!row) return null;
  // Read leniently: details saved before address/phone were required still load.
  const v = storedBusinessProfileSchema.safeParse(parse(row.business));
  return v.success
    ? { name: v.data.name, biller: v.data.biller, address: v.data.address, phone: v.data.phone, email: v.data.email, gstin: v.data.gstin ?? null, state: v.data.state ?? null, logo: v.data.logo ?? null, signature: v.data.signature ?? null, fields: v.data.fields ?? [] }
    : null;
}

export async function saveBusinessProfile(userId: string, input: unknown): Promise<BusinessProfile> {
  const v = businessProfileSchema.parse(input);
  const base = { name: v.name, biller: v.biller, address: v.address, phone: v.phone, email: v.email };
  const had = await getBusinessProfile(userId);
  // GSTIN, state, logo and signature are only sent by the tax invoice form: anything left out keeps its saved value.
  const kept = (key: "gstin" | "state" | "logo" | "signature", cur: Record<string, unknown>) => {
    const sent = v[key];
    if (sent !== undefined) return sent;
    return typeof cur[key] === "string" ? (cur[key] as string) : null;
  };
  const saved = await swap(userId, (cur) => ({
    ...base,
    gstin: kept("gstin", cur),
    state: kept("state", cur),
    logo: kept("logo", cur),
    signature: kept("signature", cur),
    // Added fields are only sent by the tax invoice and bill forms, like the logo.
    fields: v.fields !== undefined ? (v.fields ?? []) : fieldsOf(cur),
    ...(seqOf(cur) ? { invoiceSeq: seqOf(cur) } : {}),
    ...(billSeqOf(cur) ? { billSeq: billSeqOf(cur) } : {}),
  }));
  await audit({ userId, action: "settings.update", summary: had ? "Edited the company details" : "Added the company details" });
  const str = (x: unknown) => (typeof x === "string" && x ? x : null);
  return { ...base, gstin: str(saved.gstin), state: str(saved.state), logo: str(saved.logo), signature: str(saved.signature), fields: fieldsOf(saved) };
}

/** Hands out the next bill number for this account ("BILL-0001", …): never the same one twice. */
export async function nextBillNumber(userId: string): Promise<{ number: string }> {
  const saved = await swap(userId, (cur) => ({ ...cur, billSeq: billSeqOf(cur) + 1 }));
  return { number: `${BILL_PREFIX}${String(billSeqOf(saved)).padStart(4, "0")}` };
}

/** Hands out the next invoice number for this account ("INV-0001", "INV-0002", …): never the same one twice. */
export async function nextInvoiceNumber(userId: string): Promise<{ number: string }> {
  const saved = await swap(userId, (cur) => ({ ...cur, invoiceSeq: seqOf(cur) + 1 }));
  return { number: formatInvoiceNumber(seqOf(saved)) };
}
