import { todayKey } from "@/lib/dates";
import { partyBalance, phoneDigits } from "@/lib/party";
import type { BusinessProfile, Party } from "@/lib/types";

/*
 * The invoice (To collect) or statement (To pay) for one person in the Credit
 * Book: what goes on the page, shared by the website (jsPDF) and the app (HTML).
 * Its own simple layout, not the Totalio report template:
 *
 *   Concern name
 *   Issued by {biller} · Phone: {phone} · {today}
 *   ─────────────────────────
 *   No · Amount · Date · Description
 *   …
 *   Total
 *   ─────────────────────────
 *   Totalio Business
 */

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
  /** The concern / company / shop name, or "Invoice" when it isn't set */
  title: string;
  /** "Issued by Ramesh · Phone: 98470 12345 · 20 Dec 2026" */
  issued: string;
  /** "To: Muhammed · 7558864266" */
  to: string;
  rows: InvoiceRow[];
  /** What is still owed (credits − payments); below 0 is paid in advance */
  total: number;
  footer: string;
  /** "Invoice-Muhammed-2026-12-20" (no extension) */
  fileName: string;
}

export function partyInvoice(p: Party, company: BusinessProfile | null | undefined, date: (key: string) => string, today = todayKey()): PartyInvoice {
  const kind = p.book === "IN" ? "Invoice" : "Statement";
  const issued = [company?.biller ? `Issued by ${company.biller}` : null, company?.phone ? `Phone: ${company.phone}` : null, date(today)].filter(Boolean).join("  ·  ");
  const rows = [...p.entries]
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt))
    .map((e, i) => ({
      no: i + 1,
      amount: e.kind === "CREDIT" ? e.amount : -e.amount,
      date: e.date,
      description: e.note?.trim() || (e.kind === "CREDIT" ? (p.book === "IN" ? "On credit" : "Taken on credit") : p.book === "IN" ? "Payment received" : "Payment made"),
    }));
  return {
    kind,
    title: company?.name?.trim() || kind,
    issued,
    to: ["To: " + p.name, p.phone].filter(Boolean).join("  ·  "),
    rows,
    total: partyBalance(p.entries).balance,
    footer: "Totalio Business",
    fileName: `${kind}-${p.name.replace(/[^\w]+/g, "-").replace(/^-|-$/g, "") || "customer"}-${today}`,
  };
}

/** The WhatsApp message that goes with the PDF. */
export function invoiceMessage(p: Pick<Party, "name" | "book">, inv: PartyInvoice, money: (n: number) => string): string {
  const from = inv.title !== inv.kind ? ` from ${inv.title}` : "";
  if (p.book === "IN") {
    return inv.total > 0
      ? `Hello ${p.name}, please find the invoice${from} attached. Balance due: ${money(inv.total)}. Thank you.`
      : `Hello ${p.name}, please find your account statement${from} attached. Thank you.`;
  }
  return `Hello ${p.name}, please find the statement of my account with you attached${inv.total > 0 ? `. Balance: ${money(inv.total)}` : ""}. Thank you.${from ? ` – ${inv.title}` : ""}`;
}

/** wa.me link to this person, with the message; null without a phone number. */
export function invoiceWhatsAppUrl(p: Party, text: string): string | null {
  const digits = phoneDigits(p.phone);
  return digits ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}` : null;
}
