import { describe, expect, it } from "vitest";
import { durationLabel, perPhrase, periodLabel, startingPrice, type PlanOffer } from "./plans";

const offer = (id: string, months: number, amount: number, label: string) => ({ id, months, amount, label }) as PlanOffer;

describe("plan wording", () => {
  it("names periods", () => {
    expect([periodLabel(12), periodLabel(1), periodLabel(6), periodLabel(24)]).toEqual(["year", "month", "6 months", "2 years"]);
    expect([durationLabel(12), durationLabel(6)]).toEqual(["1 year", "6 months"]);
    expect([perPhrase(12), perPhrase(6)]).toEqual(["a year", "for 6 months"]);
  });

  it("shows one price for one plan, the cheapest 'from' price for several", () => {
    expect(startingPrice([offer("yearly", 12, 19900, "₹199")])).toBe("₹199 a year");
    expect(startingPrice([offer("yearly", 12, 19900, "₹199"), offer("monthly", 1, 2900, "₹29")])).toBe("from ₹29 a month");
    expect(startingPrice([])).toBe("");
  });
});
