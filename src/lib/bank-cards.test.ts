import { describe, expect, it } from "vitest";
import { accountKeyFromSlug, accountSlug, bankCardLook } from "./bank-cards";
import { accountActivity } from "./account-activity";
import type { CashPosition } from "./cash";
import type { CashEntry, ExpensePoint } from "./types";

const bank = (bankName: string) => ({ sourceType: "BANK", bankName });

describe("bankCardLook", () => {
  it("matches banks however their names are written", () => {
    for (const n of ["HDFC", "hdfc bank", "HDFC Bank Ltd."]) expect(bankCardLook(bank(n)).name).toBe("HDFC BANK");
    expect(bankCardLook(bank("State Bank of India")).mark).toBe("SBI");
    expect(bankCardLook(bank("sbi")).mark).toBe("SBI");
    expect(bankCardLook(bank("Axis")).name).toBe("AXIS BANK");
    expect(bankCardLook(bank("Bank of Baroda")).mark).toBe("BOB");
    expect(bankCardLook(bank("Bank of India")).mark).toBe("BOI");
  });
  it("gives unknown banks a steady design with their initials", () => {
    const a = bankCardLook(bank("Fino Payments"));
    expect(a.name).toBe("FINO PAYMENTS");
    expect(a.mark).toBe("FP");
    expect(bankCardLook(bank("fino payments")).colors).toEqual(a.colors);
  });
  it("has a card for cash in hand", () => {
    expect(bankCardLook({ sourceType: "CASH" }).name).toBe("CASH IN HAND");
  });
  it("round-trips account keys through the URL", () => {
    expect(accountKeyFromSlug(accountSlug("bank:federal bank"))).toBe("bank:federal bank");
  });
});

describe("accountActivity", () => {
  const e = (over: Partial<CashEntry>): CashEntry => ({ id: "x", title: "Salary", amount: 1000, startDate: "2026-12-01", endDate: "2026-12-31", note: null, sourceType: "BANK", bankName: "HDFC", createdAt: "", updatedAt: "", ...over });
  const entries = [
    e({ id: "a" }),
    e({ id: "t1", title: "Transfer", amount: -200, transferId: "t", startDate: "2026-12-05" }),
    e({ id: "t2", title: "Transfer", amount: 200, transferId: "t", sourceType: "CASH", bankName: null, startDate: "2026-12-05" }),
  ];
  const position = { state: "active", from: "2026-12-01", to: "2026-12-31", entries } as unknown as CashPosition;
  const points: ExpensePoint[] = [
    { id: "p1", categoryId: "c", particular: "Lunch", amount: 150, expenseDate: "2026-12-10", sourceType: "BANK", bankName: "hdfc" },
    { id: "p2", categoryId: "c", particular: "Tea", amount: 20, expenseDate: "2026-12-10", sourceType: "CASH", bankName: null },
  ];
  it("lists one account's money in, transfers and expenses, newest first", () => {
    const rows = accountActivity("bank:hdfc", position, entries, points);
    expect(rows.map((r) => [r.kind, r.amount])).toEqual([
      ["expense", -150],
      ["transfer-out", -200],
      ["added", 1000],
    ]);
    expect(rows[1].other).toBe("Cash in hand");
  });
});
