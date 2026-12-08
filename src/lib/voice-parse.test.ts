import { describe, expect, it } from "vitest";
import { bankVariants, parseSpoken } from "./voice-parse";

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

  it("reads prices said the short way, and common mishearings", () => {
    expect(rows("dosa two twenty")).toEqual([["Dosa", 220]]);
    expect(rows("coffee one fifty")).toEqual([["Coffee", 150]]);
    expect(rows("biryani two twenty five")).toEqual([["Biryani", 225]]);
    expect(rows("dosa 2:20")).toEqual([["Dosa", 220]]);
    expect(rows("petrol for hundred")).toEqual([["Petrol", 400]]);
    expect(rows("rent twenty-five thousand")).toEqual([["Rent", 25000]]);
    expect(rows("twenty five for juice")).toEqual([["Juice", 25]]);
    expect(rows("movie at 7:30 pm 300")).toEqual([["Movie at 7:30 pm", 300]]);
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

  it("files it where it's told: 'to the Fuel', 'under …', '… ledger'", () => {
    const c = { today: "2026-12-08", banks: ["HDFC", "SBI"], categories: ["Fuel", "Food", "Vehicle Expenses", "Office Supplies", "Phone & internet"] };
    const hear = (s: string) => {
      const r = parseSpoken(s, c);
      return { rows: r.entries.map((e) => [e.particular, e.amount]), bank: r.source?.bankName ?? r.source?.sourceType ?? null, cat: r.category, mixed: r.mixedCategories };
    };
    expect(hear("Petrol 200 from HDFC to the Fuel")).toEqual({ rows: [["Petrol", 200]], bank: "HDFC", cat: "Fuel", mixed: false });
    expect(hear("Petrol of 200 rs from cash to the Vehicle Expenses ledger")).toEqual({ rows: [["Petrol", 200]], bank: "CASH", cat: "Vehicle Expenses", mixed: false });
    expect(hear("petrol 200 from cash under vehicle expense")).toMatchObject({ rows: [["Petrol", 200]], cat: "Vehicle Expenses" });
    expect(hear("add petrol 200 in fuel from hdfc")).toMatchObject({ rows: [["Petrol", 200]], bank: "HDFC", cat: "Fuel" });
    expect(hear("petrol 200 Fuel category")).toMatchObject({ rows: [["Petrol", 200]], cat: "Fuel" });
    expect(hear("recharge 299 to phone and internet")).toMatchObject({ rows: [["Recharge", 299]], cat: "Phone & internet" });
    expect(hear("petrol 200 to fuel, lunch 150 to food")).toEqual({ rows: [["Petrol", 200], ["Lunch", 150]], bank: null, cat: "Fuel", mixed: true });
  });

  it("keeps an entry without an amount so it can be filled in", () => {
    expect(rows("coffee")).toEqual([["Coffee", null]]);
    expect(say("").entries).toEqual([]);
  });
});

describe("accounts and categories as people say them", () => {
  const c = {
    today: "2026-12-08",
    banks: ["HDFC Bank", "State Bank of India", "ICICI Bank"],
    categories: ["Fuel", "Petrol", "Food & Drinks", "Vehicle Expenses", "Travel"],
  };
  const pick = (s: string) => {
    const r = parseSpoken(s, c);
    return { rows: r.entries.map((e) => [e.particular, e.amount]), account: r.source?.bankName ?? r.source?.sourceType ?? null, category: r.category };
  };

  it("knows a bank by its short name", () => {
    expect(bankVariants("HDFC Bank")).toEqual(expect.arrayContaining(["hdfc bank", "hdfc"]));
    expect(bankVariants("State Bank of India")).toEqual(expect.arrayContaining(["state bank", "sbi"]));
    expect(pick("Petrol 200 from HDFC").account).toBe("HDFC Bank");
    expect(pick("petrol 200 from H D F C").account).toBe("HDFC Bank");
    expect(pick("petrol 200 paid from state bank").account).toBe("State Bank of India");
    expect(pick("petrol 200 from SBI account").account).toBe("State Bank of India");
  });

  it("prefers an account's exact name over another's short form", () => {
    expect(parseSpoken("tea 20 from sbi", { ...c, banks: ["State Bank of India", "SBI"] }).source?.bankName).toBe("SBI");
  });

  it("files under a category said by its first word with 'ledger' or 'under'", () => {
    expect(pick("petrol of ₹200 from cash to the vehicle ledger")).toEqual({ rows: [["Petrol", 200]], account: "CASH", category: "Vehicle Expenses" });
    expect(pick("service 900 under vehicle").category).toBe("Vehicle Expenses");
  });

  it("keeps the expense name when two category names are said", () => {
    expect(pick("Petrol 200 HDFC fuel")).toEqual({ rows: [["Petrol", 200]], account: "HDFC Bank", category: "Fuel" });
    expect(pick("Petrol 200 from HDFC to the fuel category")).toEqual({ rows: [["Petrol", 200]], account: "HDFC Bank", category: "Fuel" });
    expect(pick("taxi 300 from ICICI travel")).toEqual({ rows: [["Taxi", 300]], account: "ICICI Bank", category: "Travel" });
  });

  it("keeps a category with 'and' in it whole", () => {
    expect(pick("dosa 220 food and drinks from cash")).toEqual({ rows: [["Dosa", 220]], account: "CASH", category: "Food & Drinks" });
  });
});
