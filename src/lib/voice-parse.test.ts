import { describe, expect, it } from "vitest";
import { parseSpoken } from "./voice-parse";

// A Tuesday.
const ctx = { today: "2026-12-08", banks: ["SBI", "HDFC", "Federal Bank"], categories: ["Food", "Travel", "Groceries", "Phone & internet"] };
const say = (s: string) => parseSpoken(s, ctx);
const rows = (s: string) => say(s).entries.map((e) => [e.particular, e.amount]);

describe("parseSpoken", () => {
  it("reads one expense in different word orders", () => {
    expect(rows("Spent 220 on dosa")).toEqual([["Dosa", 220]]);
    expect(rows("dosa 220")).toEqual([["Dosa", 220]]);
    expect(rows("220 rupees for masala dosa")).toEqual([["Masala dosa", 220]]);
    expect(rows("Paid ₹1,240 for groceries at the supermarket")).toEqual([["Groceries at the supermarket", 1240]]);
    expect(rows("uber to office rs 212")).toEqual([["Uber to office", 212]]);
  });

  it("reads several expenses, with or without joining words", () => {
    expect(rows("dosa 220, coffee 40")).toEqual([["Dosa", 220], ["Coffee", 40]]);
    expect(rows("dosa 220 and coffee 40")).toEqual([["Dosa", 220], ["Coffee", 40]]);
    expect(rows("dosa 220 coffee 40 auto 80")).toEqual([["Dosa", 220], ["Coffee", 40], ["Auto", 80]]);
    expect(rows("220 for dosa 40 for coffee")).toEqual([["Dosa", 220], ["Coffee", 40]]);
    expect(rows("Petrol 500. Then groceries 640.")).toEqual([["Petrol", 500], ["Groceries", 640]]);
  });

  it("keeps 'and' inside a name", () => {
    expect(rows("bread and butter 50")).toEqual([["Bread and butter", 50]]);
  });

  it("reads amounts said in words", () => {
    expect(rows("dosa two hundred and twenty")).toEqual([["Dosa", 220]]);
    expect(rows("rent fifteen thousand")).toEqual([["Rent", 15000]]);
    expect(rows("laptop 1.5 lakh")).toEqual([["Laptop", 150000]]);
    expect(rows("phone 2k")).toEqual([["Phone", 2000]]);
    expect(rows("a hundred for parking")).toEqual([["Parking", 100]]);
    expect(rows("coffee forty five")).toEqual([["Coffee", 45]]);
  });

  it("treats a small number before a word as a quantity", () => {
    expect(rows("2 coffees 80 dosa 220")).toEqual([["2 coffees", 80], ["Dosa", 220]]);
  });

  it("reads dates", () => {
    expect(say("dosa 220 yesterday").entries[0].date).toBe("2026-12-07");
    expect(say("day before yesterday petrol 500").entries[0].date).toBe("2026-12-06");
    expect(say("coffee 40 on saturday").entries[0].date).toBe("2026-12-05");
    expect(say("movie 450 on the 3rd").entries[0]).toMatchObject({ particular: "Movie", amount: 450, date: "2026-12-03" });
    expect(say("rent 15000 on 1st december").entries[0].date).toBe("2026-12-01");
    expect(say("gift 900 on december 25").entries[0].date).toBe("2025-12-25");
    expect(say("dosa 220").entries[0].date).toBe("2026-12-08");
    // A date carries on to the next expense.
    expect(say("yesterday dosa 220 and coffee 40").entries.map((e) => e.date)).toEqual(["2026-12-07", "2026-12-07"]);
  });

  it("reads the account it was paid from", () => {
    expect(say("dosa 220 from cash")).toMatchObject({ source: { sourceType: "CASH", bankName: null }, entries: [{ particular: "Dosa", amount: 220 }] });
    expect(say("petrol 500 by SBI card").source).toEqual({ sourceType: "BANK", bankName: "SBI" });
    expect(say("petrol 500 using s b i").source).toEqual({ sourceType: "BANK", bankName: "SBI" });
    expect(say("rent 9000 from federal bank").source).toEqual({ sourceType: "BANK", bankName: "Federal Bank" });
    expect(say("dosa 220").source).toBeNull();
    const mixed = say("dosa 220 cash, petrol 500 hdfc");
    expect(mixed.source?.sourceType).toBe("CASH");
    expect(mixed.mixedSources).toBe(true);
  });

  it("finds a category by its name", () => {
    expect(say("food dosa 220")).toMatchObject({ category: "Food", entries: [{ particular: "Dosa", amount: 220 }] });
    expect(say("groceries 640").entries[0].particular).toBe("Groceries");
    expect(say("recharge 299 phone & internet").category).toBe("Phone & internet");
    expect(say("dosa 220").category).toBeNull();
  });

  it("keeps an entry without an amount so it can be filled in", () => {
    expect(rows("coffee")).toEqual([["Coffee", null]]);
    expect(say("").entries).toEqual([]);
  });
});
