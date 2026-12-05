import { describe, expect, it } from "vitest";
import { amountCell, dateCell, parseStatementTable, shortName } from "./statement-parse";

const opts = { today: "2026-12-05", cutoff: "2025-12-01" };

describe("cells", () => {
  it("reads amounts and dates the way Indian banks print them", () => {
    expect(amountCell("1,23,456.50")).toBe(123456.5);
    expect(amountCell("1,250.00 Dr")).toBe(-1250);
    expect(amountCell("(450.00)")).toBe(-450);
    expect(amountCell("-")).toBeNull();
    expect(amountCell("")).toBeNull();
    expect(dateCell("01/12/2026")).toBe("2026-12-01");
    expect(dateCell("01-12-26")).toBe("2026-12-01");
    expect(dateCell("01 Dec 2026")).toBe("2026-12-01");
    expect(dateCell("01-Dec-26")).toBe("2026-12-01");
    expect(dateCell("2026-12-01 10:22:01")).toBe("2026-12-01");
    expect(dateCell("Opening Balance")).toBeNull();
  });

  it("makes short names from narrations", () => {
    expect(shortName("UPI/DR/433812345678/RAVI TEXTILES/SBIN/ravi@okaxis/Payment")).toBe("Ravi Textiles");
    expect(shortName("UPI-SWIGGY-SWIGGY8@YBL-YESB0YBLUPI-433811112222-PAYMENT FROM PHONE")).toBe("Swiggy");
    expect(shortName("NEFT CR-HDFC0000001-ACME SOFTWARE PVT LTD-SALARY NOV")).toBe("Salary");
    expect(shortName("ATW-512345XXXXXX1234-S1ANKO12-KOCHI")).toBe("ATM cash withdrawal");
    expect(shortName("POS 512345XXXXXX1234 AMAZON PAY INDIA")).toBe("Amazon Pay India");
  });
});

describe("₹ sign read as a digit", () => {
  it("a separate stray 2 or ` before the amount is skipped", () => {
    expect(amountCell("2 1,500.00")).toBe(1500);
    expect(amountCell("`1,500.00")).toBe(1500);
    expect(amountCell("₹ 1,500.00 Dr")).toBe(-1500);
  });

  it("glued to the amount or the balance: corrected with the balance column and marked Check", () => {
    const r = parseStatementTable(
      [
        ["Date", "Narration", "Withdrawal", "Deposit", "Balance"],
        ["01/11/26", "NEFT CR-SALARY NOV", "", "₹50,000.00", "₹60,000.00"],
        ["02/11/26", "UPI-SWIGGY-433811112222", "21,500.00", "", "₹58,500.00"],
        ["03/11/26", "UPI-RAVI TEXTILES-433811113333", "₹620.00", "", "257,880.00"],
        ["04/11/26", "UPI-ZOMATO-433811114444", "2310.00", "", "257,570.00"],
        ["05/11/26", "UPI-FAMILY PACK-433811115555", "2,250.00", "", "55,320.00"],
      ],
      opts,
    );
    expect(r.rows.map((x) => x.amount)).toEqual([50000, 1500, 620, 310, 2250]);
    expect(r.corrected).toBe(3);
    expect(r.unsure).toBe(0);
    expect(r.rows.filter((x) => x.unsure).length).toBe(3);
  });
});

describe("parseStatementTable", () => {
  it("HDFC-style export: withdrawal / deposit columns, old rows left out", () => {
    const r = parseStatementTable(
      [
        ["HDFC BANK Ltd.", "", "", "", "", "", ""],
        ["Statement of account", "", "", "", "", "", ""],
        ["Date", "Narration", "Chq./Ref.No.", "Value Dt", "Withdrawal Amt.", "Deposit Amt.", "Closing Balance"],
        ["15/11/25", "UPI-OLD SHOP-old@ybl-433800000001", "0000433800000001", "15/11/25", "100.00", "", "9,900.00"],
        ["01/12/26", "NEFT CR-HDFC0000001-ACME SOFTWARE PVT LTD-SALARY NOV", "N123", "01/12/26", "", "50,000.00", "59,900.00"],
        ["02/12/26", "UPI-SWIGGY-SWIGGY8@YBL-YESB0YBLUPI-433811112222-PAYMENT", "0000433811112222", "02/12/26", "450.00", "", "59,450.00"],
        ["03/12/26", "ATW-512345XXXXXX1234-S1ANKO12-KOCHI", "S1ANKO12", "03/12/26", "2,000.00", "", "57,450.00"],
      ],
      opts,
    );
    expect(r.bank).toBe("HDFC");
    expect(r.older).toBe(1);
    expect(r.checked).toBe(true);
    expect(r.unsure).toBe(0);
    expect(r.rows.map((x) => [x.date, x.type, x.amount, x.particular])).toEqual([
      ["2026-12-01", "credit", 50000, "Salary"],
      ["2026-12-02", "debit", 450, "Swiggy"],
      ["2026-12-03", "debit", 2000, "ATM cash withdrawal"],
    ]);
    expect(r.rows[1].kind).toBe("Food");
    // The balance after the left-out November 2025 row is what the account held when the added rows start.
    expect(r.opening).toEqual({ amount: 9900, date: "2026-12-01" });
  });

  it("SBI-style: newest first, wrapped narrations, opening balance row", () => {
    const r = parseStatementTable(
      [
        ["Txn Date", "Value Date", "Description", "Ref No./Cheque No.", "Debit", "Credit", "Balance"],
        ["04 Dec 2026", "04 Dec 2026", "TO TRANSFER-UPI/DR/433812345678/RAVI TEXTILES/SBIN/ravi@okaxis/Payment", "TRANSFER TO 4897", "1,250.00", "", "8,750.00"],
        ["", "", "Ravi shirt", "", "", "", ""],
        ["03 Dec 2026", "03 Dec 2026", "BY TRANSFER-UPI/CR/433899999999/ANU/FDRL/anu@okicici/rent share", "", "", "5,000.00", "10,000.00"],
        ["", "", "Opening Balance", "", "", "", "5,000.00"],
      ],
      opts,
    );
    expect(r.rows.map((x) => [x.date, x.type, x.amount])).toEqual([
      ["2026-12-03", "credit", 5000],
      ["2026-12-04", "debit", 1250],
    ]);
    expect(r.rows[1].particular).toBe("Ravi Textiles");
    expect(r.rows[1].narration).toContain("Ravi shirt");
    expect(r.unsure).toBe(0);
    expect(r.opening).toEqual({ amount: 5000, date: "2026-12-03" });
  });

  it("one amount column with Dr/Cr, and an amount the balance shows is in the wrong column", () => {
    const r = parseStatementTable(
      [
        ["Transaction Date", "Particulars", "Amount", "Dr / Cr", "Balance"],
        ["01/12/2026", "Opening balance", "", "", "1,000.00"],
        ["02/12/2026", "IMPS-P2A-433800001111-KUMAR", "300.00", "DR", "700.00"],
        ["03/12/2026", "INT.PD:01-09-2026 TO 30-11-2026", "12.00", "DR", "712.00"], // printed as DR, the balance went up
        ["04/12/2026", "POS 512345XXXXXX1234 PETROL PUMP KOCHI", "500.00", "DR", "212.00"],
      ],
      opts,
    );
    expect(r.rows.map((x) => [x.type, x.amount, x.particular])).toEqual([
      ["debit", 300, "Kumar"],
      ["credit", 12, "Interest"],
      ["debit", 500, "Petrol Pump Kochi"],
    ]);
    expect(r.rows[2].kind).toBe("Fuel");
    expect(r.opening).toEqual({ amount: 1000, date: "2026-12-02" });
  });

  it("flags rows that don't match the balance", () => {
    const r = parseStatementTable(
      [
        ["Date", "Narration", "Debit", "Credit", "Balance"],
        ["01/12/2026", "A SHOP", "100.00", "", "900.00"],
        ["02/12/2026", "B SHOP", "100.00", "", "500.00"],
        ["03/12/2026", "C SHOP", "100.00", "", "400.00"],
      ],
      opts,
    );
    expect(r.rows.map((x) => x.unsure)).toEqual([false, true, false]);
    // No opening balance printed: worked back from the first row (900 + 100).
    expect(r.opening).toEqual({ amount: 1000, date: "2026-12-01" });
  });

  it("explains when the file isn't a statement", () => {
    expect(() => parseStatementTable([["Name", "Phone"]], opts)).toThrow(/transactions table/);
  });
});
