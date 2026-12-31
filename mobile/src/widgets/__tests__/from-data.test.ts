/* The background widget update: the same cards as the open app, from saved data only. */
import { QueryClient } from "@tanstack/react-query";

const mockClient = new QueryClient();
const mockShow = jest.fn();
jest.mock("~/lib/query-client", () => ({ get queryClient() { return mockClient; } }));
jest.mock("../index", () => ({ showOnWidget: (...a: unknown[]) => mockShow(...a), getWidgetPrefs: () => ({ hideAmounts: false }) }));

import { cashPosition } from "@/lib/cash";
import { retentionCutoffKey, todayKey } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import type { CashEntry, ExpensePoint } from "@/lib/types";
import { balanceCard } from "../cards";
import { updateWidgetsFromCache, widgetRanges } from "../from-data";

const today = todayKey();
const shift = (days: number) => {
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const entry = (over: Partial<CashEntry>): CashEntry => ({
  id: "c1", title: "Salary", amount: 20000, startDate: shift(-10), endDate: shift(-1), note: null, sourceType: "CASH" as CashEntry["sourceType"],
  bankName: null, createdAt: "", updatedAt: "", ...over,
});
const point = (expenseDate: string, amount: number) => ({ id: `${expenseDate}-${amount}`, amount, expenseDate, categoryId: "k" }) as unknown as ExpensePoint;

beforeEach(() => {
  mockClient.clear();
  mockShow.mockClear();
});

describe("widgets from saved data", () => {
  it("does nothing when nothing is saved", () => {
    updateWidgetsFromCache();
    expect(mockShow).not.toHaveBeenCalled();
  });

  it("Total balance matches the dashboard, using the year's spending for the current period", () => {
    const cash = [entry({ startDate: shift(-5), endDate: today })];
    const year = { from: retentionCutoffKey(), to: today };
    const pts = [point(shift(-3), 1500), point(shift(-20), 999)]; // the second is before this period
    mockClient.setQueryData(["cash"], cash);
    mockClient.setQueryData(["points", year.from, year.to], pts);
    updateWidgetsFromCache();
    const money = (n: number) => formatMoney(n, "INR");
    const expected = balanceCard(cashPosition(cash, [pts[0]], today), money, false);
    expect(mockShow).toHaveBeenCalledWith("balance", expected);
    expect(expected.amount).toBe(money(18500));
  });

  it("skips Total balance when the period's spending isn't saved (no wrong number)", () => {
    // A period ending after today is not covered by the year's list (it stops at today).
    mockClient.setQueryData(["cash"], [entry({ startDate: shift(-5), endDate: shift(5) })]);
    updateWidgetsFromCache();
    expect(mockShow.mock.calls.find((c) => c[0] === "balance")).toBeUndefined();
  });

  it("works out the ranges the background refresh fetches", () => {
    const r = widgetRanges([entry({ startDate: shift(-5), endDate: shift(5) })], today);
    expect(r.year).toEqual({ from: retentionCutoffKey(), to: today });
    expect(r.window).toEqual({ from: shift(-5), to: shift(5) });
    expect(widgetRanges(undefined, today).window).toBeNull();
  });
});
