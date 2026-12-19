import { describe, expect, it } from "vitest";
import { invoiceMessage, invoiceWhatsAppUrl, partyInvoice } from "./party-invoice";
import type { Party } from "./types";

const e = (id: string, kind: "CREDIT" | "PAYMENT", amount: number, date: string, note: string | null = null) => ({ id, partyId: "p", kind, amount, date, note, cashEntryId: null, expenseId: null, createdAt: `${date}T10:00:00Z`, updatedAt: "" });
const party = (book: "IN" | "OUT", entries = [e("2", "PAYMENT", 300, "2026-12-20"), e("1", "CREDIT", 500, "2026-12-18", "Old balance")]): Party => ({ id: "p", book, name: "Muhammed Ali", phone: "7558864266", note: null, createdAt: "", updatedAt: "", entries });
const money = (n: number) => `₹${n}`;
const date = (k: string) => k;

describe("partyInvoice", () => {
  it("lists entries oldest first, payments negative, with the balance as total", () => {
    const inv = partyInvoice(party("IN"), { name: "Kumar Traders", biller: "Ramesh", phone: "98470 12345" }, date, "2026-12-21");
    expect(inv.kind).toBe("Invoice");
    expect(inv.title).toBe("Kumar Traders");
    expect(inv.issued).toBe("Issued by Ramesh  ·  Phone: 98470 12345  ·  2026-12-21");
    expect(inv.rows).toEqual([
      { no: 1, amount: 500, date: "2026-12-18", description: "Old balance" },
      { no: 2, amount: -300, date: "2026-12-20", description: "Payment received" },
    ]);
    expect(inv.total).toBe(200);
    expect(inv.footer).toBe("Totalio Business");
    expect(inv.fileName).toBe("Invoice-Muhammed-Ali-2026-12-21");
  });

  it("falls back to the kind as title and skips missing company details", () => {
    const inv = partyInvoice(party("OUT"), null, date, "2026-12-21");
    expect(inv.kind).toBe("Statement");
    expect(inv.title).toBe("Statement");
    expect(inv.issued).toBe("2026-12-21");
    expect(inv.rows[1].description).toBe("Payment made");
  });

  it("writes the WhatsApp message and link to the person's number", () => {
    const p = party("IN");
    const inv = partyInvoice(p, { name: "Kumar Traders", biller: null, phone: null }, date);
    const text = invoiceMessage(p, inv, money);
    expect(text).toBe("Hello Muhammed Ali, please find the invoice from Kumar Traders attached. Balance due: ₹200. Thank you.");
    expect(invoiceWhatsAppUrl(p, text)).toBe(`https://wa.me/917558864266?text=${encodeURIComponent(text)}`);
    expect(invoiceWhatsAppUrl({ ...p, phone: null }, text)).toBeNull();
  });
});
