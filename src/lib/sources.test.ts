import { describe, expect, it } from "vitest";
import { distinctSources, normalizeSource, planBankChange, sourceKey, sourceLabel } from "./sources";
import { balancesBySource, cashPosition } from "./cash";

describe("money sources", () => {
  it("treats anything that isn't a bank as cash in hand (old rows)", () => {
    expect(normalizeSource(undefined, undefined)).toEqual({ sourceType: "CASH", bankName: null });
    expect(normalizeSource("CASH", "SBI")).toEqual({ sourceType: "CASH", bankName: null });
    expect(sourceLabel({})).toBe("Cash in hand");
  });

  it("matches banks by name ignoring case and spaces; unnamed bank is 'Bank'", () => {
    expect(sourceKey({ sourceType: "BANK", bankName: " sbi " })).toBe(sourceKey({ sourceType: "BANK", bankName: "SBI" }));
    expect(sourceLabel({ sourceType: "BANK", bankName: "  " })).toBe("Bank");
  });

  it("lists cash first, then banks A–Z, without duplicates", () => {
    const list = distinctSources([
      { sourceType: "BANK", bankName: "HDFC" },
      { sourceType: "CASH" },
      { sourceType: "BANK", bankName: "axis" },
      { sourceType: "BANK", bankName: "hdfc" },
    ]);
    expect(list.map((o) => o.label)).toEqual(["Cash in hand", "axis", "HDFC"]);
  });
});

describe("balance by source", () => {
  const entries = [
    { id: "s", title: "Salary", amount: 30000, startDate: "2027-01-01", endDate: "2027-01-31", sourceType: "BANK" as const, bankName: "SBI" },
    { id: "c", title: "Cash", amount: 5000, startDate: "2027-01-01", endDate: "2027-01-31" },
  ];
  const points = [
    { amount: 1000, expenseDate: "2027-01-05" }, // old row: cash in hand
    { amount: 2500, expenseDate: "2027-01-06", sourceType: "BANK" as const, bankName: "sbi" },
    { amount: 700, expenseDate: "2027-01-07", sourceType: "BANK" as const, bankName: "HDFC" },
    { amount: 99, expenseDate: "2026-12-31" }, // outside the period
  ];

  it("splits added and spent per source and sums to the combined balance", () => {
    const pos = cashPosition(entries, points, "2027-01-10");
    const rows = balancesBySource(pos, points);
    expect(rows.map((r) => [r.label, r.added, r.spent, r.balance])).toEqual([
      ["Cash in hand", 5000, 1000, 4000],
      ["HDFC", 0, 700, -700],
      ["SBI", 30000, 2500, 27500],
    ]);
    if (pos.state !== "active") throw new Error("expected active");
    expect(rows.reduce((s, r) => s + r.balance, 0)).toBe(pos.balance);
  });
});

describe("renaming or deleting a bank", () => {
  const cash = [
    { id: "s", title: "Salary", amount: 30000, sourceType: "BANK", bankName: "SBII" },
    { id: "c", title: "Pocket", amount: 500, sourceType: "CASH", bankName: null },
    { id: "h", title: "Bonus", amount: 1000, sourceType: "BANK", bankName: "HDFC" },
    // SBII → cash
    { id: "t1", title: "Transfer to Cash in hand", amount: -200, sourceType: "BANK", bankName: "sbii", transferId: "T" },
    { id: "t2", title: "Transfer from SBII", amount: 200, sourceType: "CASH", bankName: null, transferId: "T" },
    // HDFC → SBII
    { id: "u1", title: "Transfer to SBII", amount: -50, sourceType: "BANK", bankName: "HDFC", transferId: "U" },
    { id: "u2", title: "Transfer from HDFC", amount: 50, sourceType: "BANK", bankName: "SBII", transferId: "U" },
  ];
  const expenses = [
    { id: "e1", sourceType: "BANK", bankName: "SBII" },
    { id: "e2", sourceType: "BANK", bankName: "HDFC" },
    { id: "e3", sourceType: "CASH", bankName: null },
  ];
  const KEY = "bank:sbii";

  it("renames every entry, transfer title and expense of the bank", () => {
    const p = planBankChange(KEY, { kind: "rename", to: { sourceType: "BANK", bankName: "SBI" } }, cash, expenses);
    expect(p.deleteCash).toEqual([]);
    expect(p.expenses).toEqual(["e1"]);
    expect(p.expenseSource).toEqual({ sourceType: "BANK", bankName: "SBI" });
    const byId = Object.fromEntries(p.cash.map((c) => [c.id, c]));
    expect(byId.s).toMatchObject({ title: "Salary", bankName: "SBI" });
    expect(byId.t1).toMatchObject({ title: "Transfer to Cash in hand", bankName: "SBI" });
    expect(byId.t2).toMatchObject({ title: "Transfer from SBI", sourceType: "CASH" });
    expect(byId.u1).toMatchObject({ title: "Transfer to SBI", bankName: "HDFC" });
    expect(byId.c).toBeUndefined();
    expect(byId.h).toBeUndefined();
  });

  it("merging into the bank on the other side of a transfer removes that transfer", () => {
    const p = planBankChange(KEY, { kind: "rename", to: { sourceType: "BANK", bankName: "hdfc" } }, cash, expenses);
    expect(p.deleteCash.sort()).toEqual(["u1", "u2"]);
    expect(p.cash.map((c) => c.id).sort()).toEqual(["s", "t1", "t2"]);
  });

  it("deleting removes its money and transfers and moves its expenses to cash in hand", () => {
    const p = planBankChange(KEY, { kind: "delete" }, cash, expenses);
    expect(p.deleteCash.sort()).toEqual(["s", "t1", "t2", "u1", "u2"]);
    expect(p.cash).toEqual([]);
    expect(p.expenses).toEqual(["e1"]);
    expect(p.expenseSource).toEqual({ sourceType: "CASH", bankName: null });
  });

  it("refuses cash in hand", () => {
    expect(() => planBankChange("cash", { kind: "delete" }, cash, expenses)).toThrow();
  });
});
