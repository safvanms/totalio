import { describe, expect, it } from "vitest";
import { monthsBetween, perDayAfterSavings, savedIn, savingMilestone, savingMilestoneText, savingProgress, savingRowAmount, savingsSummary } from "./savings";
import { cashPosition } from "./cash";

const row = (savingId: string, amount: number, startDate: string) => ({ savingId, amount, startDate });

describe("savings", () => {
  it("adds up what was put in and taken out", () => {
    const cash = [row("s1", -1000, "2026-11-05"), row("s1", -500, "2026-12-02"), row("s1", 200, "2026-12-10"), row("s2", -9999, "2026-12-01")];
    expect(savedIn(cash, "s1")).toBe(1300);
    expect(savedIn(cash, "s1", "2026-11-30")).toBe(1000);
    expect(savingRowAmount("IN", 250)).toBe(-250);
    expect(savingRowAmount("OUT", 250)).toBe(250);
  });

  it("counts months with both ends included", () => {
    expect(monthsBetween("2026-12", "2026-12")).toBe(1);
    expect(monthsBetween("2026-12", "2027-05")).toBe(6);
    expect(monthsBetween("2026-12", "2026-10")).toBe(0);
  });

  it("works out this month's amount from the target and date", () => {
    // ₹12,000 to go at the start of December, by the end of May: 6 months → ₹2,000 a month.
    const s = { id: "s1", target: 15000, targetDate: "2027-05-31", monthly: null };
    const cash = [row("s1", -3000, "2026-10-01"), row("s1", -500, "2026-12-03")];
    const p = savingProgress(s, cash, "2026-12-19");
    expect(p.saved).toBe(3500);
    expect(p.savedThisMonth).toBe(500);
    expect(p.perMonth).toBe(2000);
    expect(p.monthLeft).toBe(1500);
    expect(p.toGo).toBe(11500);
    expect(p.reached).toBe(false);
    expect(p.monthsLeft).toBe(6);
  });

  it("uses the monthly amount when set, but never more than what's left", () => {
    expect(savingProgress({ id: "s1", target: null, targetDate: null, monthly: 2500 }, [], "2026-12-19").perMonth).toBe(2500);
    const nearly = savingProgress({ id: "s1", target: 10000, targetDate: null, monthly: 2500 }, [row("s1", -9000, "2026-11-01")], "2026-12-19");
    expect(nearly.perMonth).toBe(1000);
    const done = savingProgress({ id: "s1", target: 10000, targetDate: null, monthly: 2500 }, [row("s1", -10000, "2026-11-01")], "2026-12-19");
    expect(done.reached).toBe(true);
    expect(done.perMonth).toBe(0);
    expect(done.share).toBe(1);
  });

  it("flags a passed target date", () => {
    const p = savingProgress({ id: "s1", target: 5000, targetDate: "2026-11-30", monthly: null }, [row("s1", -1000, "2026-10-01")], "2026-12-19");
    expect(p.late).toBe(true);
    expect(p.monthsLeft).toBe(0);
    expect(p.perMonth).toBe(4000);
  });

  it("sums every Savings and holds back what's still to save", () => {
    const savings = [
      { id: "a", target: null, targetDate: null, monthly: 3000 },
      { id: "b", target: null, targetDate: null, monthly: 2000 },
    ];
    const sum = savingsSummary(savings, [row("a", -3000, "2026-12-01"), row("b", -500, "2026-12-02"), row("b", -4000, "2026-01-01")], "2026-12-19");
    expect(sum).toEqual({ total: 7500, monthGoal: 5000, monthSaved: 3500, monthLeft: 1500 });
    // ₹10,000 left, ₹1,500 to save, 10 days: ₹850 a day.
    expect(perDayAfterSavings(10000, 10, 1500)).toBe(850);
    expect(perDayAfterSavings(1000, 10, 5000)).toBe(0);
  });

  it("lowers the balance without counting as added or spent", () => {
    const entries = [
      { id: "salary", title: "Salary", amount: 30000, startDate: "2026-12-01", endDate: "2026-12-31" },
      { id: "sv", title: "To savings: Trip", amount: -5000, startDate: "2026-12-02", endDate: "2026-12-02", transferId: "t1", savingId: "s1" },
    ];
    const p = cashPosition(entries, [{ amount: 1000, expenseDate: "2026-12-03" }], "2026-12-19");
    expect(p.state).toBe("active");
    if (p.state !== "active") return;
    expect(p.added).toBe(30000);
    expect(p.saved).toBe(5000);
    expect(p.spent).toBe(1000);
    expect(p.balance).toBe(24000);
  });
});

describe("savingMilestone", () => {
  it("returns the highest milestone just passed, only when money went in", () => {
    expect(savingMilestone(2000, 3000, 10000)).toBe(25);
    expect(savingMilestone(2000, 8000, 10000)).toBe(75);
    expect(savingMilestone(9000, 10000, 10000)).toBe(100);
    expect(savingMilestone(3000, 4000, 10000)).toBeNull();
    expect(savingMilestone(6000, 5000, 10000)).toBeNull();
    expect(savingMilestone(0, 5000, null)).toBeNull();
  });
  it("words the milestone", () => {
    const money = (n: number) => `₹${n}`;
    expect(savingMilestoneText(50, "Goa trip", 5000, 10000, money).title).toBe("50% of Goa trip saved");
    expect(savingMilestoneText(100, "Goa trip", 10000, 10000, money).title).toBe("Goa trip: goal reached! 🎉");
  });
});
