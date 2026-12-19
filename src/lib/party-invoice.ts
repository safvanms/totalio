import { todayKey } from "@/lib/dates";
import { partyBalance, phoneDigits } from "@/lib/party";
import type { BusinessProfile, Party } from "@/lib/types";

/*
 * The invoice (To collect) or statement (To pay) for one person in the Credit
 * Book: what goes on the page, shared by the website (jsPDF) and the app (HTML).
 * Its own layout, not the Totalio report template:
 *
 *   Company name                                   Invoice
 *   Address                         Date           :  21 Dec 2026
 *   Phone : …                       Invoice Number :  INV-0007
 *   Email : …
 *
 *   Customer Name : …                         Number :  …
 *   ──────────────────────────────────────────────────────
 *   Sl No   Description                  Date        Amount
 *   ──────────────────────────────────────────────────────
 *   1       …                            …           ₹300.00
 *
 *                                  Total Amount Due : ₹300.00
 *   ──────────────────────────────────────────────────────
 *       Please contact us if you have any questions regarding this invoice.
 *                     Thank you for your business!
 *                  TOTALIO BUSINESS , PRIVACY BY DESIGN
 */

/** "INV-0007": the account's invoice counter, at least four digits. */
export function formatInvoiceNumber(n: number): string {
  return `INV-${String(n).padStart(4, "0")}`;
}

export interface InvoiceRow {
  no: number;
  /** Credit is +, a payment is − */
  amount: number;
  /** YYYY-MM-DD */
  date: string;
  description: string;
}

export interface PartyInvoice {
  kind: "Invoice" | "Statement";
  /** Unique per account, from the server: "INV-0007" */
  number: string;
  /** YYYY-MM-DD the invoice was made */
  date: string;
  /** The shop keeping the book; "" for anything not filled in */
  company: { name: string; address: string; phone: string; email: string; biller: string };
  customer: { name: string; phone: string };
  rows: InvoiceRow[];
  /** What is still owed (credits − payments); below 0 is paid in advance */
  total: number;
  /** "Total Amount Due", "Total Balance" or "Paid in Advance" (shown with the total as a positive amount) */
  totalLabel: string;
  footer: { note: string; thanks: string; brand: string };
  /** "INV-0007-Muhammed" (no extension) */
  fileName: string;
}

export function partyInvoice(p: Party, company: BusinessProfile | null | undefined, number: string, today = todayKey()): PartyInvoice {
  const kind = p.book === "IN" ? "Invoice" : "Statement";
  const rows = [...p.entries]
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt))
    .map((e, i) => ({
      no: i + 1,
      amount: e.kind === "CREDIT" ? e.amount : -e.amount,
      date: e.date,
      description: e.note?.trim() || (e.kind === "CREDIT" ? (p.book === "IN" ? "On credit" : "Taken on credit") : p.book === "IN" ? "Payment received" : "Payment made"),
    }));
  const total = partyBalance(p.entries).balance;
  const s = (v: string | null | undefined) => v?.trim() ?? "";
  return {
    kind,
    number,
    date: today,
    company: { name: s(company?.name), address: s(company?.address), phone: s(company?.phone), email: s(company?.email), biller: s(company?.biller) },
    customer: { name: p.name, phone: s(p.phone) },
    rows,
    total,
    totalLabel: total < 0 ? "Paid in Advance" : p.book === "IN" ? "Total Amount Due" : "Total Balance",
    footer: {
      note: `Please contact us if you have any questions regarding this ${kind.toLowerCase()}.`,
      thanks: "Thank you for your business!",
      brand: "TOTALIO BUSINESS , PRIVACY BY DESIGN",
    },
    fileName: `${number}-${p.name.replace(/[^\w]+/g, "-").replace(/^-|-$/g, "") || "customer"}`,
  };
}

/** Most lines the WhatsApp text lists; older ones are summed into one line (the PDF has them all). */
const TEXT_ROWS = 25;

/**
 * The invoice itself as the WhatsApp message (*bold* is WhatsApp's):
 *
 *   *Lulu hyper market*
 *   Invoice INV-0007 · 21 Dec 2026
 *   To: Sheru
 *
 *   1. 18 Dec 2026 · Rice · ₹500
 *   2. 20 Dec 2026 · Payment received · -₹200
 *
 *   *Total due: ₹300*
 */
export function invoiceText(p: Pick<Party, "name" | "book">, inv: PartyInvoice, money: (n: number) => string, date: (key: string) => string): string {
  const amount = (n: number) => (n < 0 ? "-" : "") + money(Math.abs(n));
  const head = [...(inv.company.name ? [`*${inv.company.name}*`] : []), `${inv.kind} ${inv.number} · ${date(inv.date)}`, `To: ${p.name}`];
  const shown = inv.rows.slice(-TEXT_ROWS);
  const hidden = inv.rows.slice(0, inv.rows.length - shown.length);
  const lines = shown.map((r) => `${r.no}. ${date(r.date)} · ${r.description} · ${amount(r.amount)}`);
  if (hidden.length) lines.unshift(`(${hidden.length} earlier ${hidden.length === 1 ? "entry" : "entries"}: ${amount(hidden.reduce((s, r) => s + r.amount, 0))})`);
  const label = inv.total < 0 ? "Paid in advance" : p.book === "IN" && inv.total > 0 ? "Total due" : "Total";
  return [...head, "", ...lines, "", `*${label}: ${money(Math.abs(inv.total))}*`].join("\n");
}

/** wa.me link to this person, with the message; null without a phone number. */
export function invoiceWhatsAppUrl(p: Party, text: string): string | null {
  const digits = phoneDigits(p.phone);
  return digits ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}` : null;
}
