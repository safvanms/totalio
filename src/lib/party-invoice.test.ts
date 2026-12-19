import { describe, expect, it } from "vitest";
import { formatInvoiceNumber, invoiceText, invoiceWhatsAppUrl, partyInvoice } from "./party-invoice";
import type { Party } from "./types";

const e = (id: string, kind: "CREDIT" | "PAYMENT", amount: number, date: string, note: string | null = null) => ({ id, partyId: "p", kind, amount, date, note, cashEntryId: null, expenseId: null, createdAt: `${date}T10:00:00Z`, updatedAt: "" });
const party = (book: "IN" | "OUT", entries = [e("2", "PAYMENT", 300, "2026-12-20"), e("1", "CREDIT", 500, "2026-12-18", "Old balance")]): Party => ({ id: "p", book, name: "Muhammed Ali", phone: "7558864266", note: null, createdAt: "", updatedAt: "", entries });
const money = (n: number) => `₹${n}`;
const date = (k: string) => k;

describe("formatInvoiceNumber", () => {
  it("pads to four digits and grows past them", () => {
    expect(formatInvoiceNumber(7)).toBe("INV-0007");
    expect(formatInvoiceNumber(12345)).toBe("INV-12345");
  });
});

describe("partyInvoice", () => {
  it("lists entries oldest first, payments negative, with the balance as total", () => {
    const inv = partyInvoice(party("IN"), { name: "Kumar Traders", biller: "Ramesh", address: "MG Road, Kochi", phone: "98470 12345", email: "shop@example.com" }, "INV-0007", "2026-12-21");
    expect(inv.kind).toBe("Invoice");
    expect(inv.number).toBe("INV-0007");
    expect(inv.date).toBe("2026-12-21");
    expect(inv.company).toEqual({ name: "Kumar Traders", address: "MG Road, Kochi", phone: "98470 12345", email: "shop@example.com", biller: "Ramesh" });
    expect(inv.customer).toEqual({ name: "Muhammed Ali", phone: "7558864266" });
    expect(inv.totalLabel).toBe("Total Amount Due");
    expect(inv.rows).toEqual([
      { no: 1, amount: 500, date: "2026-12-18", description: "Old balance" },
      { no: 2, amount: -300, date: "2026-12-20", description: "Payment received" },
    ]);
    expect(inv.total).toBe(200);
    expect(inv.footer.brand).toBe("TOTALIO BUSINESS , PRIVACY BY DESIGN");
    expect(inv.footer.note).toBe("Please contact us if you have any questions regarding this invoice.");
    expect(inv.fileName).toBe("INV-0007-Muhammed-Ali");
  });

  it("leaves missing company details empty", () => {
    const inv = partyInvoice(party("OUT"), null, "INV-0001", "2026-12-21");
    expect(inv.kind).toBe("Statement");
    expect(inv.company).toEqual({ name: "", address: "", phone: "", email: "", biller: "" });
    expect(inv.totalLabel).toBe("Total Balance");
    expect(inv.rows[1].description).toBe("Payment made");
  });
});

describe("invoiceText", () => {
  it("writes the invoice out as the WhatsApp message, to the person's number", () => {
    const p = party("IN");
    const inv = partyInvoice(p, { name: "Lulu hyper market", biller: null, address: null, phone: null, email: null }, "INV-0007", "2026-12-21");
    const text = invoiceText(p, inv, money, date);
    expect(text).toBe(
      ["*Lulu hyper market*", "Invoice INV-0007 · 2026-12-21", "To: Muhammed Ali", "", "1. 2026-12-18 · Old balance · ₹500", "2. 2026-12-20 · Payment received · -₹300", "", "*Total due: ₹200*"].join("\n"),
    );
    expect(invoiceWhatsAppUrl(p, text)).toBe(`https://wa.me/917558864266?text=${encodeURIComponent(text)}`);
    expect(invoiceWhatsAppUrl({ ...p, phone: null }, text)).toBeNull();
  });

  it("sums older lines into one when the list is long, and says when it's paid in advance", () => {
    const entries = Array.from({ length: 30 }, (_, i) => e(String(i), "PAYMENT", 10, `2026-11-${String(i + 1).padStart(2, "0")}`));
    const p = party("IN", entries);
    const text = invoiceText(p, partyInvoice(p, null, "INV-0002"), money, date);
    expect(text).toContain("(5 earlier entries: -₹50)");
    expect(text.split("\n").filter((l) => /^\d+\. /.test(l))).toHaveLength(25);
    expect(text).toContain("*Paid in advance: ₹300*");
  });
});
