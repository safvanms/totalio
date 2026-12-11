import { describe, expect, it } from "vitest";
import type { Budget, Category, ExpensePoint } from "@/lib/types";
import { addMonths, analyzeAll, analyzeBudget, daysInMonth, indexSpending, niceRound, prorateFor, suggestionFor, type AnalyzeOptions } from "./budget";

const money = (n: number) => `₹${Math.round(n * 100) / 100}`;
const opts = (today: string, month = today.slice(0, 7)): AnalyzeOptions => ({ month, today, earliest: "2025-11-01", money, date: (k) => k });

const cat = (id: string, name: string, type: Category["type"] = "NORMAL"): Category => ({
  id,
  code: id.toUpperCase(),
  name,
  description: null,
  color: "#6366f1",
  icon: "Tag",
  type,
  formula: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  expenseCount: 0,
  total: 0,
  dependentIds: [],
});
let n = 0;
const pt = (categoryId: string, expenseDate: string, amount: number, particular = "x"): ExpensePoint => ({ id: `p${n++}`, categoryId, expenseDate, amount, particular });
const budget = (over: Partial<Budget> = {}): Budget => ({
  id: "b1",
  categoryId: "food",
  amount: 3000,
  startDate: "2026-06-01",
  alertAt: 80,
  rollover: false,
  note: null,
  createdAt: "2026-06-01T00:00:00.000Z",
  updatedAt: "2026-06-01T00:00:00.000Z",
  ...over,
});
const food = cat("food", "Food");

describe("calendar helpers", () => {
  it("months and rounding", () => {
    expect(daysInMonth("2026-02")).toBe(28);
    expect(daysInMonth("2028-02")).toBe(29);
    expect(addMonths("2026-01", -2)).toBe("2025-11");
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(niceRound(712)).toBe(750);
    expect(niceRound(3420)).toBe(3500);
    expect(niceRound(0)).toBe(0);
  });
});

describe("pro-rating", () => {
  it("a budget set on the 10th of a 30-day month counts the remaining 21 days", () => {
    expect(prorateFor(3000, "2026-11-10")).toEqual({ totalDays: 30, activeDays: 21, pct: 70, amount: 2100 });
    const points = [pt("food", "2026-11-05", 999), pt("food", "2026-11-12", 500)];
    const a = analyzeBudget(budget({ startDate: "2026-11-10" }), food, indexSpending(points), opts("2026-11-15"));
    expect(a.prorated).toBe(true);
    expect(a.proratePct).toBe(70);
    expect(a.limit).toBe(2100);
    // Spending before the start day doesn't count.
    expect(a.spent).toBe(500);
    expect(a.elapsedDays).toBe(6);
    expect(a.daysLeft).toBe(16);
    expect(a.insights.some((i) => i.id === "prorated")).toBe(true);
  });

  it("uses the full amount from the next month", () => {
    const a = analyzeBudget(budget({ startDate: "2026-11-10" }), food, indexSpending([]), opts("2026-12-03"));
    expect(a.prorated).toBe(false);
    expect(a.limit).toBe(3000);
  });

  it("is upcoming before it starts", () => {
    const a = analyzeBudget(budget({ startDate: "2026-12-20" }), food, indexSpending([]), opts("2026-12-10"));
    expect(a.status).toBe("upcoming");
  });
});

describe("history and advice", () => {
  // 3000 a month; spent 3600, 3700, 3800 in Sep–Nov (over three months in a row).
  const points = [
    pt("food", "2026-08-10", 2500),
    pt("food", "2026-09-10", 3600),
    pt("food", "2026-10-10", 3700),
    pt("food", "2026-11-10", 3800),
    pt("food", "2026-12-02", 400),
  ];
  const a = analyzeBudget(budget(), food, indexSpending(points), opts("2026-12-05"));

  it("finds the over-budget streak with average overspend", () => {
    expect(a.overStreak).toBe(3);
    expect(a.avgOverAmount).toBe(700);
    expect(a.avgOverPct).toBe(23);
    const streak = a.insights.find((i) => i.id === "streak")!;
    expect(streak.tone).toBe("critical");
    expect(streak.text).toContain("23% more than your Food budget");
    expect(streak.text).toContain("on average ₹700 more each month");
    expect(streak.text).toContain("If this spending is necessary, update the budget");
    expect(streak.text).toContain("otherwise, take care of spending on Food");
    expect(streak.action?.kind).toBe("raise");
    expect(streak.action!.amount).toBeGreaterThan(3000);
  });

  it("works out the usual spend, trend and a suggestion", () => {
    expect(a.history.map((h) => h.month)).toEqual(["2026-08", "2026-09", "2026-10", "2026-11"]);
    // weighted 3·3800 + 2·3700 + 1·3600 = 22400 / 6
    expect(a.usual).toBeCloseTo(3733.33, 1);
    expect(a.suggested).toBe(4000);
    expect(a.trendPct).toBeGreaterThan(8);
  });

  it("projects the month end and blends in the usual month early on", () => {
    // Day 5: straight line would be 400/5·31 = 2480; blended with the usual month it's higher.
    expect(a.projected).toBeGreaterThan(2480);
    expect(a.safeDaily).toBeCloseTo((3000 - 400) / 27, 1);
  });
});

describe("today's allowance", () => {
  it("spreads what was left this morning over the days left, minus today's spending", () => {
    // 3100 in December (31 days); 600 spent before today, 50 today; today is the 11th → 21 days left.
    const points = [pt("food", "2026-12-02", 600), pt("food", "2026-12-11", 50), pt("food", "2026-11-20", 10)];
    const a = analyzeBudget(budget({ amount: 3100 }), food, indexSpending(points), opts("2026-12-11"));
    expect(a.daysLeft).toBe(21);
    expect(a.spentToday).toBe(50);
    expect(a.todayAllowance).toBeCloseTo((3100 - 600) / 21, 1);
    expect(a.leftToday).toBeCloseTo((3100 - 600) / 21 - 50, 1);
    // Entries in the last 30 days (Nov 12 – Dec 11).
    expect(a.recentCount).toBe(3);
  });

  it("goes negative when today takes more than its share, and is 0 for past months", () => {
    const points = [pt("food", "2026-12-11", 500)];
    const a = analyzeBudget(budget({ amount: 3100 }), food, indexSpending(points), opts("2026-12-11"));
    expect(a.leftToday).toBeLessThan(0);
    const past = analyzeBudget(budget({ amount: 3100 }), food, indexSpending(points), opts("2026-12-11", "2026-11"));
    expect(past.todayAllowance).toBe(0);
    expect(past.leftToday).toBe(0);
  });
});

describe("status", () => {
  it("over, at risk and warning", () => {
    const idx = indexSpending([pt("food", "2026-12-01", 3100)]);
    expect(analyzeBudget(budget(), food, idx, opts("2026-12-10")).status).toBe("over");
    const fast = indexSpending([pt("food", "2026-12-01", 1500)]);
    expect(analyzeBudget(budget(), food, fast, opts("2026-12-10")).status).toBe("risk");
    const late = indexSpending([pt("food", "2026-12-02", 2500)]);
    expect(analyzeBudget(budget(), food, late, opts("2026-12-29")).status).toBe("warning");
    const calm = indexSpending([pt("food", "2026-12-02", 500)]);
    const ok = analyzeBudget(budget(), food, calm, opts("2026-12-15"));
    expect(ok.status).toBe("ok");
    expect(ok.insights[0].id).toBe("on-track");
  });
});

describe("rollover", () => {
  it("carries unused money into the next month, never a negative amount", () => {
    const points = [pt("food", "2026-10-05", 2000), pt("food", "2026-11-05", 3500)];
    const b = budget({ startDate: "2026-10-01", rollover: true });
    const nov = analyzeBudget(b, food, indexSpending(points), opts("2026-11-20"));
    expect(nov.carry).toBe(1000);
    expect(nov.limit).toBe(4000);
    expect(nov.status).not.toBe("over");
    const dec = analyzeBudget(b, food, indexSpending(points), opts("2026-12-02"));
    expect(dec.carry).toBe(500);
  });
});

describe("overview", () => {
  it("totals, health, suggestions for categories without a budget", () => {
    const travel = cat("travel", "Travel");
    const group = cat("grp", "Group", "CALCULATED");
    const points = [
      pt("food", "2026-12-02", 500),
      pt("travel", "2026-10-03", 1200),
      pt("travel", "2026-11-03", 1300),
      pt("travel", "2026-12-03", 300),
    ];
    const o = analyzeAll([budget(), budget({ id: "b2", categoryId: null, amount: 2000 })], [food, travel, group], points, opts("2026-12-15"));
    expect(o.items).toHaveLength(1);
    expect(o.overall?.name).toBe("All spending");
    expect(o.totals.limit).toBe(3000);
    expect(o.totals.spent).toBe(500);
    expect(o.suggestions.map((s) => s.category.id)).toEqual(["travel"]);
    expect(o.suggestions[0].suggested).toBe(1400);
    expect(o.unbudgetedSpent).toBe(300);
    expect(o.notices.some((n) => n.id === "sum-over-overall")).toBe(true);
    expect(o.health).not.toBeNull();
    expect(o.trend.at(-1)?.month).toBe("2026-12");
  });

  it("suggests an amount from history for the form", () => {
    const s = suggestionFor("food", [pt("food", "2026-10-01", 1000), pt("food", "2026-11-03", 1000)], { today: "2026-12-10", earliest: "2025-11-01" });
    expect(s.usual).toBe(1000);
    expect(s.suggested).toBe(1100);
  });
});
