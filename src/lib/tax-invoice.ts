import { z } from "zod";
import { MAX_AMOUNT, roundMoney, toMinor, fromMinor } from "@/lib/money";
import { isValidDateKey } from "@/lib/dates";
import type { BusinessProfile } from "@/lib/types";

/*
 * Tax invoices and bills (Totalio Business): what one holds, the GST maths and
 * the words for the amount. A bill is the plain version: Sl No, item, quantity,
 * price and total, less any advance paid. Both are kept in the same list; a
 * bill's number starts with "BILL-" (its own series), an invoice's with "INV-". Shared by the website (jsPDF, src/lib/tax-invoice-pdf.ts)
 * and the app (HTML, mobile/src/features/invoices/pdf.ts). The page:
 *
 *                            Tax Invoice
 *   ┌──────────────────────────────────────────────────────┐
 *   │ [logo]  Company name                                 │
 *   │         Address                                      │
 *   │         Phone: …                 Email: …            │
 *   │         GSTIN: …                 State: 32-Kerala    │
 *   ├───────────────────────────┬──────────────────────────┤
 *   │ Bill To:                  │ Invoice Details:         │
 *   │ Customer, address, phone  │ No: INV-0021  Date: …    │
 *   ├──┬──────────┬─────┬───┬────┬──────┬─────┬────────────┤
 *   │# │Item Name │HSN  │Qty│Unit│Price │GST  │ Amount     │
 *   │  │  …  (the table stretches to fill the page)  …     │
 *   │  │Total     │     │ 1 │    │      │     │ ₹10,500.00 │
 *   ├──┴──────────┴─────┴───┴────┼──────┴─────┴────────────┤
 *   │ Notes                      │ Sub Total / CGST / SGST │
 *   │                            │ Total, in words         │
 *   │                            │ Received / Balance      │
 *   └────────────────────────────┴─────────────────────────┘
 *                                ┌─────────────────────────┐
 *                                │ For Company:            │
 *                                │    Authorized Signatory │
 *                                └─────────────────────────┘
 *   Totalio Business - Privacy by Design   [logo] Totalio   www.totalio.in
 */

/** GST state codes (the first two digits of a GSTIN). */
export const GST_STATES: { code: string; name: string }[] = [
  { code: "01", name: "Jammu and Kashmir" },
  { code: "02", name: "Himachal Pradesh" },
  { code: "03", name: "Punjab" },
  { code: "04", name: "Chandigarh" },
  { code: "05", name: "Uttarakhand" },
  { code: "06", name: "Haryana" },
  { code: "07", name: "Delhi" },
  { code: "08", name: "Rajasthan" },
  { code: "09", name: "Uttar Pradesh" },
  { code: "10", name: "Bihar" },
  { code: "11", name: "Sikkim" },
  { code: "12", name: "Arunachal Pradesh" },
  { code: "13", name: "Nagaland" },
  { code: "14", name: "Manipur" },
  { code: "15", name: "Mizoram" },
  { code: "16", name: "Tripura" },
  { code: "17", name: "Meghalaya" },
  { code: "18", name: "Assam" },
  { code: "19", name: "West Bengal" },
  { code: "20", name: "Jharkhand" },
  { code: "21", name: "Odisha" },
  { code: "22", name: "Chhattisgarh" },
  { code: "23", name: "Madhya Pradesh" },
  { code: "24", name: "Gujarat" },
  { code: "26", name: "Dadra and Nagar Haveli and Daman and Diu" },
  { code: "27", name: "Maharashtra" },
  { code: "29", name: "Karnataka" },
  { code: "30", name: "Goa" },
  { code: "31", name: "Lakshadweep" },
  { code: "32", name: "Kerala" },
  { code: "33", name: "Tamil Nadu" },
  { code: "34", name: "Puducherry" },
  { code: "35", name: "Andaman and Nicobar Islands" },
  { code: "36", name: "Telangana" },
  { code: "37", name: "Andhra Pradesh" },
  { code: "38", name: "Ladakh" },
  { code: "97", name: "Other Territory" },
];

/** "32-Kerala", as printed on the invoice; "" for no state. */
export const stateLabel = (code: string | null | undefined) => {
  const s = GST_STATES.find((x) => x.code === code);
  return s ? `${s.code}-${s.name}` : "";
};

export const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** The state a GSTIN belongs to (its first two digits), or null. */
export function stateOfGstin(gstin: string | null | undefined): string | null {
  const v = gstin?.trim().toUpperCase() ?? "";
  if (!GSTIN_RE.test(v)) return null;
  return GST_STATES.some((s) => s.code === v.slice(0, 2)) ? v.slice(0, 2) : null;
}

/** The usual GST rates, for the picker. */
export const GST_RATES = [0, 0.25, 3, 5, 12, 18, 28] as const;

/* What an invoice holds ---------------------------------------------------- */

const text = (max: number, msg = `Keep it under ${max} characters`) => z.string().trim().max(max, msg).default("");

export const gstinSchema = z
  .string()
  .trim()
  .transform((v) => v.toUpperCase())
  .refine((v) => !v || GSTIN_RE.test(v), "That GSTIN doesn't look right (15 characters, e.g. 32ABCDE1234F1Z5)")
  .default("");

export const stateSchema = z
  .string()
  .trim()
  .refine((v) => !v || GST_STATES.some((s) => s.code === v), "Pick a state")
  .default("");

export const taxInvoiceItemSchema = z.object({
  name: z.string().trim().min(1, "Enter the item name").max(200, "Keep the item name under 200 characters"),
  hsn: text(20, "Keep the HSN/SAC under 20 characters"),
  qty: z.number({ invalid_type_error: "Enter the quantity" }).finite().positive("Quantity must be more than 0").max(1_000_000, "That quantity is too large"),
  unit: text(20, "Keep the unit under 20 characters"),
  price: z.number({ invalid_type_error: "Enter the price" }).finite().min(0, "Price can't be negative").max(MAX_AMOUNT, "That price is too large"),
  /** GST rate in percent (0 = no GST) */
  gst: z.number().finite().min(0, "GST can't be negative").max(100, "GST can't be over 100%").default(0),
});

/** A field the person adds to the company or customer details: "Field name: value" on the page. */
export const extraFieldSchema = z.object({
  label: z.string().trim().min(1, "Enter the field name").max(40, "Keep the field name under 40 characters"),
  value: z.string().trim().min(1, "Enter the field value").max(200, "Keep the field value under 200 characters"),
});
export const MAX_EXTRA_FIELDS = 10;
export const extraFieldsSchema = z.array(extraFieldSchema).max(MAX_EXTRA_FIELDS, `At most ${MAX_EXTRA_FIELDS} added fields`).default([]);
export type ExtraField = z.infer<typeof extraFieldSchema>;

export type DocKind = "invoice" | "bill";
export const BILL_PREFIX = "BILL-";
/** A saved bill or invoice: told apart by its number. */
export const kindOf = (doc: { number: string }): DocKind => (doc.number.startsWith(BILL_PREFIX) ? "bill" : "invoice");

export const taxInvoiceCustomerSchema = z.object({
  /** Required on an invoice (checked in taxInvoiceInputSchema); a bill can leave it empty. */
  name: z.string().trim().max(100, "Keep the name under 100 characters").default(""),
  phone: text(20, "That number is too long").refine((v) => !v || /^[+\d][\d\s-]*$/.test(v), "Use digits only, e.g. 98470 12345"),
  address: text(300),
  gstin: gstinSchema,
  state: stateSchema,
  fields: extraFieldsSchema,
});

/** The private part of an invoice: sealed as one value on encrypted accounts. */
export const taxInvoiceSecretSchema = z.object({
  customer: taxInvoiceCustomerSchema,
  items: z.array(taxInvoiceItemSchema).min(1, "Add at least one item").max(100, "At most 100 items on one invoice"),
  /** Paid so far */
  received: z.number().finite().min(0, "Received can't be negative").max(MAX_AMOUNT).default(0),
  notes: text(500),
});

export const taxInvoiceInputSchema = taxInvoiceSecretSchema
  .extend({
    date: z.string({ required_error: "Date is required" }).refine(isValidDateKey, "Enter a valid date"),
    /** Which series the number comes from. Not part of the sealed value. */
    kind: z.enum(["invoice", "bill"]).default("invoice"),
  })
  .superRefine((v, ctx) => {
    if (v.kind === "invoice" && !v.customer.name) ctx.addIssue({ code: "custom", path: ["customer", "name"], message: "Enter the customer's name" });
    if (v.kind === "bill" && toMinor(v.received) > v.items.reduce((s, it) => s + toMinor(roundMoney(it.qty * it.price)), 0))
      ctx.addIssue({ code: "custom", path: ["received"], message: "The advance can't be more than the total" });
  });

export type TaxInvoiceSecret = z.infer<typeof taxInvoiceSecretSchema>;
export type TaxInvoiceInput = z.input<typeof taxInvoiceInputSchema>;
export type TaxInvoiceItem = z.infer<typeof taxInvoiceItemSchema>;

export interface TaxInvoice extends TaxInvoiceSecret {
  id: string;
  /** "INV-0021" */
  number: string;
  /** YYYY-MM-DD */
  date: string;
  createdAt: string;
  updatedAt: string;
}

/* The maths ------------------------------------------------------------------ */

export interface InvoiceLine extends TaxInvoiceItem {
  no: number;
  /** qty × price */
  taxable: number;
  tax: number;
  /** taxable + tax */
  amount: number;
}

export interface TaxLine {
  /** "CGST @9%", "SGST @9%", "IGST @18%" */
  label: string;
  amount: number;
}

export interface InvoiceTotals {
  lines: InvoiceLine[];
  qty: number;
  /** Before tax */
  subTotal: number;
  taxes: TaxLine[];
  total: number;
  received: number;
  balance: number;
  /** Any item has GST: show the GST column and the tax lines */
  hasTax: boolean;
  /** Seller and buyer in different states: IGST instead of CGST + SGST */
  interState: boolean;
}

const pct = (n: number) => `${Number(n.toFixed(2))}%`;

/** Line amounts, the GST split and the totals, all to the paisa. */
export function invoiceTotals(inv: Pick<TaxInvoiceSecret, "items" | "received"> & { customer: Pick<TaxInvoiceSecret["customer"], "state" | "gstin"> }, sellerState: string | null | undefined): InvoiceTotals {
  const lines: InvoiceLine[] = inv.items.map((it, i) => {
    const taxable = roundMoney(it.qty * it.price);
    const tax = roundMoney((taxable * (it.gst || 0)) / 100);
    return { ...it, no: i + 1, taxable, tax, amount: fromMinor(toMinor(taxable) + toMinor(tax)) };
  });
  const buyerState = inv.customer.state || stateOfGstin(inv.customer.gstin) || "";
  const interState = !!sellerState && !!buyerState && sellerState !== buyerState;
  const byRate = new Map<number, number>();
  for (const l of lines) if (l.gst > 0) byRate.set(l.gst, (byRate.get(l.gst) ?? 0) + toMinor(l.tax));
  const taxes: TaxLine[] = [];
  for (const [rate, minor] of [...byRate.entries()].sort((a, b) => a[0] - b[0])) {
    if (interState) taxes.push({ label: `IGST @${pct(rate)}`, amount: fromMinor(minor) });
    else {
      const half = Math.floor(minor / 2);
      taxes.push({ label: `CGST @${pct(rate / 2)}`, amount: fromMinor(minor - half) }, { label: `SGST @${pct(rate / 2)}`, amount: fromMinor(half) });
    }
  }
  const subTotal = fromMinor(lines.reduce((s, l) => s + toMinor(l.taxable), 0));
  const total = fromMinor(lines.reduce((s, l) => s + toMinor(l.amount), 0));
  const received = roundMoney(inv.received || 0);
  return {
    lines,
    qty: Number(lines.reduce((s, l) => s + l.qty, 0).toFixed(3)),
    subTotal,
    taxes,
    total,
    received,
    balance: fromMinor(toMinor(total) - toMinor(received)),
    hasTax: lines.some((l) => l.gst > 0),
    interState,
  };
}

/* Amount in words (Indian numbering: thousand, lakh, crore) ------------------- */

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function belowHundred(n: number) {
  return n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ""}`;
}

function belowThousand(n: number) {
  const h = Math.floor(n / 100);
  const r = n % 100;
  return [h ? `${ONES[h]} Hundred` : "", r ? belowHundred(r) : ""].filter(Boolean).join(" ");
}

/** 10500 → "Ten Thousand Five Hundred"; 0 → "Zero". */
export function numberInWords(n: number): string {
  n = Math.floor(Math.abs(n));
  if (n === 0) return "Zero";
  const parts: string[] = [];
  const crore = Math.floor(n / 10_000_000);
  n %= 10_000_000;
  const lakh = Math.floor(n / 100_000);
  n %= 100_000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  if (crore) parts.push(`${numberInWords(crore)} Crore`);
  if (lakh) parts.push(`${belowHundred(lakh)} Lakh`);
  if (thousand) parts.push(`${belowHundred(thousand)} Thousand`);
  if (n) parts.push(belowThousand(n));
  return parts.join(" ");
}

/** 10500.5 → "Ten Thousand Five Hundred Rupees and Fifty Paise only". */
export function rupeesInWords(amount: number): string {
  const minor = Math.abs(toMinor(amount));
  const rupees = Math.floor(minor / 100);
  const paise = minor % 100;
  return `${numberInWords(rupees)} Rupees${paise ? ` and ${belowHundred(paise)} Paise` : ""} only`;
}

/* What goes on the page --------------------------------------------------------- */

export interface InvoiceSeller {
  name: string;
  /** Fields the person added to the company details */
  fields: ExtraField[];
  address: string;
  phone: string;
  email: string;
  gstin: string;
  /** "32-Kerala" */
  state: string;
  /** data: URL, or "" */
  logo: string;
  /** The signatory's signature as a data: URL, or "" */
  signature: string;
}

export interface InvoicePage {
  kind: DocKind;
  /** "Tax Invoice" with a GSTIN, "Invoice" without; "Bill" for a bill */
  title: string;
  number: string;
  date: string;
  seller: InvoiceSeller;
  customer: TaxInvoiceSecret["customer"] & { stateLabel: string };
  totals: InvoiceTotals;
  words: string;
  notes: string;
  footer: { left: string };
  /** "INV-0021-Abdul" (no extension) */
  fileName: string;
}

/** @param kind for a draft (no number yet); otherwise read from the number */
export function invoicePage(inv: TaxInvoice, profile: BusinessProfile | null | undefined, kind: DocKind = kindOf(inv)): InvoicePage {
  const s = (v: string | null | undefined) => v?.trim() ?? "";
  const bill = kind === "bill";
  const sellerState = profile?.state || stateOfGstin(profile?.gstin) || "";
  // A bill has no GST: its total is quantity × price.
  const totals = invoiceTotals(bill ? { ...inv, items: inv.items.map((it) => ({ ...it, gst: 0 })) } : inv, sellerState);
  return {
    kind,
    title: bill ? "Bill" : profile?.gstin ? "Tax Invoice" : "Invoice",
    number: inv.number,
    date: inv.date,
    seller: {
      name: s(profile?.name),
      fields: profile?.fields ?? [],
      address: s(profile?.address),
      phone: s(profile?.phone),
      email: s(profile?.email),
      gstin: s(profile?.gstin),
      state: stateLabel(sellerState),
      logo: s(profile?.logo),
      signature: s(profile?.signature),
    },
    customer: { ...inv.customer, fields: inv.customer.fields ?? [], stateLabel: stateLabel(inv.customer.state || stateOfGstin(inv.customer.gstin)) },
    totals,
    // A bill's words are for what's left to pay (the grand total after the advance).
    words: rupeesInWords(bill ? totals.balance : totals.total),
    notes: inv.notes,
    footer: { left: "Totalio Business - Privacy by Design" },
    fileName: `${inv.number}-${inv.customer.name.replace(/[^\w]+/g, "-").replace(/^-|-$/g, "") || (bill ? "bill" : "customer")}`,
  };
}
