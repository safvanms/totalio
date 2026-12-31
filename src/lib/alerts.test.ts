import { describe, expect, it } from "vitest";
import type { Budget, Category, ExpensePoint } from "@/lib/types";
import { budgetAlerts, savedIn, savingAlert } from "./alerts";

const money = (n: number) => `₹${n}`;
const food: Category = {
  id: "food", code: "C1", name: "Food", description: null, color: "#6366f1", icon: "Tag", type: "NORMAL", formula: null,
  createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", expenseCount: 0, total: 0, dependentIds: [],
};
const budget: Budget = {
  id: "b1", categoryId: "food", amount: 1000, startDate: "2026-01-01", alertAt: 80, rollover: false, note: null,
  createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
};
const pt = (id: string, amount: number, expenseDate = "2026-12-15"): ExpensePoint => ({ id, categoryId: "food", amount, expenseDate, particular: "x" });
const now = new Date("2026-12-15T12:00:00");
const run = (after: ExpensePoint[], created: ExpensePoint[]) =>
  budgetAlerts({ budgets: [budget], categories: [food], after, createdIds: created.map((p) => p.id), createdDates: created.map((p) => p.expenseDate), money, date: (k) => k, now });

describe("budget alerts", () => {
  it("announces the warning level when an expense crosses it", () => {
    const n = pt("n", 750);
    const [a] = run([pt("a", 100), n], [n]);
    expect(a.event).toBe("budget_warning");
    expect(a.title).toBe("Food budget: 85% used");
  });
  it("announces going over the limit", () => {
    const n = pt("n", 300);
    const [a] = run([pt("a", 850), n], [n]);
    expect(a.event).toBe("budget_over");
    expect(a.title).toBe("Food budget exceeded");
  });
  it("stays quiet when the line was already crossed, or nothing is crossed", () => {
    const n = pt("n", 10);
    expect(run([pt("a", 900), n], [n])).toEqual([]);
    expect(run([pt("a", 100), n], [n])).toEqual([]);
  });
  it("ignores back-dated entries", () => {
    const n = pt("n", 900, "2026-12-01");
    expect(run([n], [n])).toEqual([]);
  });
});

describe("savings alerts", () => {
  it("money taken out", () => {
    const a = savingAlert({ name: "Trip", target: 10000, before: 5000, after: 3000, money });
    expect(a?.event).toBe("saving_out");
    expect(a?.title).toBe("Money taken from Trip");
    expect(a?.body).toBe("₹2000 taken out. ₹3000 left in Trip.");
  });
  it("a milestone when money goes in, nothing without a target", () => {
    expect(savingAlert({ name: "Trip", target: 10000, before: 4000, after: 5000, money })?.event).toBe("saving_milestone");
    expect(savingAlert({ name: "Trip", target: null, before: 4000, after: 5000, money })).toBeNull();
    expect(savingAlert({ name: "Trip", target: 10000, before: 4000, after: 4100, money })).toBeNull();
  });
  it("money put in is stored as negative rows", () => {
    expect(savedIn([{ amount: -500 }, { amount: -250 }, { amount: 100 }])).toBe(650);
  });
});
