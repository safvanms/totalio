import { describe, expect, it } from "vitest";
import { invoiceTotals, numberInWords, rupeesInWords, stateOfGstin, taxInvoiceInputSchema } from "./tax-invoice";

const customer = { name: "A", phone: "", address: "", gstin: "", state: "" };

describe("tax invoice maths", () => {
  it("splits GST into CGST and SGST in the same state", () => {
    const t = invoiceTotals({ customer: { ...customer, state: "32" }, items: [{ name: "Fee", hsn: "", qty: 1, unit: "", price: 10500, gst: 18 }], received: 0 }, "32");
    expect(t.subTotal).toBe(10500);
    expect(t.taxes).toEqual([
      { label: "CGST @9%", amount: 945 },
      { label: "SGST @9%", amount: 945 },
    ]);
    expect(t.total).toBe(12390);
    expect(t.balance).toBe(12390);
  });

  it("uses IGST between states, and keeps the paisa when the tax is odd", () => {
    const t = invoiceTotals({ customer: { ...customer, state: "29" }, items: [{ name: "X", hsn: "", qty: 3, unit: "", price: 0.35, gst: 5 }], received: 0.5 }, "32");
    expect(t.interState).toBe(true);
    expect(t.taxes).toEqual([{ label: "IGST @5%", amount: 0.05 }]);
    expect(t.total).toBe(1.1);
    expect(t.balance).toBe(0.6);
  });

  it("has no tax lines without GST", () => {
    const t = invoiceTotals({ customer, items: [{ name: "Fee", hsn: "", qty: 2, unit: "", price: 250, gst: 0 }], received: 500 }, null);
    expect(t.hasTax).toBe(false);
    expect(t.taxes).toEqual([]);
    expect(t.balance).toBe(0);
  });
});

describe("amount in words", () => {
  it("uses the Indian system", () => {
    expect(numberInWords(10500)).toBe("Ten Thousand Five Hundred");
    expect(numberInWords(1234567)).toBe("Twelve Lakh Thirty Four Thousand Five Hundred Sixty Seven");
    expect(numberInWords(250000000)).toBe("Twenty Five Crore");
    expect(rupeesInWords(10500)).toBe("Ten Thousand Five Hundred Rupees only");
    expect(rupeesInWords(99.5)).toBe("Ninety Nine Rupees and Fifty Paise only");
    expect(rupeesInWords(0)).toBe("Zero Rupees only");
  });
});

describe("input", () => {
  it("reads the state from a GSTIN and checks it", () => {
    expect(stateOfGstin("32abcde1234f1z5")).toBe("32");
    expect(stateOfGstin("32ABCDE1234F1Z")).toBeNull();
    const bad = taxInvoiceInputSchema.safeParse({ date: "2026-12-22", customer: { ...customer, gstin: "123" }, items: [{ name: "a", qty: 1, price: 1 }] });
    expect(bad.success).toBe(false);
  });
});
