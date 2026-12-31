import { balanceCard, budgetCard, budgetFigures, savingsCard, signedOutCard } from "../cards";
import type { BudgetOverview } from "@/lib/budget";
import type { CashPosition } from "@/lib/cash";

const money = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const active = (over: Partial<Extract<CashPosition, { state: "active" }>> = {}): CashPosition => ({
  state: "active",
  from: "2027-01-01",
  to: "2027-01-31",
  entries: [],
  added: 10000,
  saved: 0,
  spent: 3000,
  balance: 7000,
  cashInHand: 7000,
  overspent: 0,
  daysLeft: 20,
  spentShare: 0.3,
  ...over,
});

describe("widget cards", () => {
  it("Total balance: cash in hand, share left and days, as on the dashboard", () => {
    const c = balanceCard(active(), money, false);
    expect(c).toMatchObject({ state: "ok", amount: "₹7,000", detail: "70% left · 20 days to go", extra: "Spent ₹3,000 of ₹10,000", tone: "good", url: "totalio:///cash" });
    expect(c.progress).toBeCloseTo(0.7);
    expect(balanceCard(active({ spentShare: 0.6, cashInHand: 4000 }), money, false).tone).toBe("warn");
    expect(balanceCard(active({ overspent: 500, cashInHand: 0, spentShare: 1.05 }), money, false)).toMatchObject({ amount: "-₹500", detail: "Overspent this period", tone: "bad", progress: 0 });
    expect(balanceCard(active({ daysLeft: 1 }), money, false).detail).toContain("1 day to go");
  });

  it("Total balance: nothing set up yet", () => {
    expect(balanceCard({ state: "none" }, money, false)).toMatchObject({ state: "empty", amount: "Add money" });
    expect(balanceCard({ state: "inactive", upcoming: null, lastEnded: null }, money, false)).toMatchObject({ state: "empty", amount: "No period" });
  });

  it("hidden amounts: no figure, detail or bar leaks", () => {
    const cards = [
      balanceCard(active(), money, true),
      savingsCard({ total: 5000, monthGoal: 1000, monthSaved: 400, monthLeft: 600 }, 2, money, true),
      budgetCard({ limit: 20000, spent: 5000, remaining: 15000, daysLeft: 10 }, money, true),
    ];
    for (const c of cards) {
      expect(c).toMatchObject({ state: "hidden", amount: "••••", detail: "Amounts hidden", extra: "", progress: -1 });
      expect(JSON.stringify(c)).not.toMatch(/₹/);
    }
    // Empty and signed-out cards have no amounts to hide.
    expect(balanceCard({ state: "none" }, money, true).state).toBe("empty");
  });

  it("Total savings: total, and this month's goal when there is one", () => {
    expect(savingsCard({ total: 5000, monthGoal: 1000, monthSaved: 400, monthLeft: 600 }, 2, money, false)).toMatchObject({
      amount: "₹5,000",
      detail: "₹400 of ₹1,000 this month",
      extra: "₹600 still to put in",
      progress: 0.4,
    });
    expect(savingsCard({ total: 5000, monthGoal: 0, monthSaved: 0, monthLeft: 0 }, 1, money, false)).toMatchObject({ detail: "Across 1 goal", progress: -1 });
    expect(savingsCard({ total: 0, monthGoal: 0, monthSaved: 0, monthLeft: 0 }, 0, money, false).state).toBe("empty");
  });

  it("Budget: left of the limit, and a per-day figure that moves with the days (iOS timeline)", () => {
    const f = { limit: 20000, spent: 5000, remaining: 15000, daysLeft: 10 };
    expect(budgetCard(f, money, false)).toMatchObject({ amount: "₹15,000", detail: "Left of ₹20,000 this month", extra: "About ₹1,500 a day · 10 days left", tone: "good", progress: 0.25 });
    expect(budgetCard(f, money, false, 5).extra).toBe("About ₹3,000 a day · 5 days left");
    expect(budgetCard({ ...f, spent: 17000, remaining: 3000 }, money, false).tone).toBe("warn");
    expect(budgetCard({ ...f, spent: 21000, remaining: -1000 }, money, false)).toMatchObject({ amount: "-₹1,000", tone: "bad", progress: 1, extra: "Spent ₹21,000" });
    expect(budgetCard(null, money, false).state).toBe("empty");
  });

  it("Budget figures: the overall budget first, else the category budgets added up", () => {
    const a = (o: object) => ({ isCurrent: true, status: "on-track", limit: 100, spent: 40, remaining: 60, daysLeft: 9, ...o });
    const totals = { limit: 300, spent: 90, remaining: 210, usedPct: 30, projected: 0, safeDaily: 0, daysLeft: 9 };
    const ov = (overall: object | null, items: object[]) => ({ overall, items, totals }) as unknown as BudgetOverview;
    expect(budgetFigures(ov(a({ limit: 500, spent: 100, remaining: 400 }), [a({})]))).toEqual({ limit: 500, spent: 100, remaining: 400, daysLeft: 9 });
    expect(budgetFigures(ov(null, [a({})]))).toEqual({ limit: 300, spent: 90, remaining: 210, daysLeft: 9 });
    expect(budgetFigures(ov(a({ status: "upcoming" }), [a({ status: "upcoming" })]))).toBeNull();
    expect(budgetFigures(ov(null, []))).toBeNull();
    expect(budgetFigures(null)).toBeNull();
  });

  it("signed out: no numbers", () => {
    expect(signedOutCard("Budget", "totalio:///budgets")).toMatchObject({ state: "signedOut", amount: "Sign in", progress: -1 });
  });
});
