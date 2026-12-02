import { describe, expect, it } from "vitest";
import { distinctSources, normalizeSource, sourceKey, sourceLabel } from "./sources";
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
