import { describe, expect, it } from "vitest";
import { matchCategory } from "./bill-scan";
import type { BillScanResult } from "@/lib/bill-scan-types";
import type { Category } from "@/lib/types";

const cat = (id: string, name: string) => ({ id, name }) as Category;
const cats = [cat("1", "Food & Groceries"), cat("2", "Fuel"), cat("3", "Electricity"), cat("4", "Train Tickets")];
const result = (p: Partial<BillScanResult>): BillScanResult => ({
  isBill: true, merchant: null, title: "", total: 100, currency: "INR", date: null, billNumber: null,
  category: null, categoryHint: "", items: [], confidence: "high", problem: null, ...p,
});

describe("matchCategory", () => {
  it("uses the exact name the AI picked", () => {
    expect(matchCategory(result({ category: "Fuel", categoryHint: "Groceries" }), cats)?.id).toBe("2");
  });
  it("ignores a name that is not one of the user's", () => {
    expect(matchCategory(result({ category: "Shopping", categoryHint: "" }), cats)).toBeNull();
  });
  it("matches loosely from the hint on encrypted accounts", () => {
    expect(matchCategory(result({ categoryHint: "Groceries", title: "Groceries at Reliance Fresh" }), cats)?.id).toBe("1");
    expect(matchCategory(result({ categoryHint: "Electricity", title: "Electricity bill · Oct" }), cats)?.id).toBe("3");
    expect(matchCategory(result({ categoryHint: "Travel", title: "Train ticket Kochi to Chennai" }), cats)?.id).toBe("4");
  });
  it("returns nothing when nothing fits", () => {
    expect(matchCategory(result({ categoryHint: "Medical", title: "Apollo Pharmacy" }), cats)).toBeNull();
  });
});
