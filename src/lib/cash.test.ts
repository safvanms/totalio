import { describe, expect, it } from "vitest";
import { activeCashWindow, balancesBySource, cashBalanceSeries, cashPosition, fundsShortfalls } from "./cash";

const e = (id: string, amount: number, startDate: string, endDate: string, title = id) => ({ id, title, amount, startDate, endDate });
const p = (amount: number, expenseDate: string) => ({ amount, expenseDate });

describe("cash in hand", () => {
  const salary = e("salary", 25000, "2027-01-01", "2027-01-31");
  const bonus = e("bonus", 5000, "2027-01-10", "2027-01-31");

  it("is 'none' when money was never added", () => {
    expect(cashPosition([], [p(100, "2027-01-05")], "2027-01-05")).toEqual({ state: "none" });
  });

  it("deducts expenses in the period from the money added", () => {
    const pos = cashPosition([salary], [p(1000, "2027-01-02"), p(550.5, "2027-01-20"), p(99, "2026-12-31")], "2027-01-20");
    expect(pos.state).toBe("active");
    if (pos.state !== "active") return;
    expect(pos.added).toBe(25000);
    expect(pos.spent).toBe(1550.5);
    expect(pos.cashInHand).toBe(23449.5);
    expect(pos.overspent).toBe(0);
    expect(pos.daysLeft).toBe(12);
  });

  it("combines additions in the same period (salary + bonus = 30,000)", () => {
    const pos = cashPosition([salary, bonus], [p(2000, "2027-01-05"), p(3000, "2027-01-15")], "2027-01-15");
    if (pos.state !== "active") throw new Error("expected active");
    expect(pos.added).toBe(30000);
    expect(pos.cashInHand).toBe(25000);
    expect(pos.from).toBe("2027-01-01");
    expect(pos.to).toBe("2027-01-31");
  });

  it("keeps an overlapping addition in the pool after its own period ends", () => {
    const shortBonus = e("b", 5000, "2027-01-10", "2027-01-12");
    const pos = cashPosition([salary, shortBonus], [], "2027-01-20");
    if (pos.state !== "active") throw new Error("expected active");
    expect(pos.added).toBe(30000);
  });

  it("does not count additions that start in the future", () => {
    const later = e("later", 1000, "2027-01-25", "2027-01-31");
    const pos = cashPosition([salary, later], [], "2027-01-20");
    if (pos.state !== "active") throw new Error("expected active");
    expect(pos.added).toBe(25000);
  });

  it("shows 0 and the overspent amount when expenses exceed the cash", () => {
    const pos = cashPosition([salary], [p(20000, "2027-01-03"), p(7500.25, "2027-01-04")], "2027-01-05");
    if (pos.state !== "active") throw new Error("expected active");
    expect(pos.cashInHand).toBe(0);
    expect(pos.overspent).toBe(2500.25);
    expect(pos.balance).toBe(-2500.25);
  });

  it("does not carry over to the next period", () => {
    const pos = cashPosition([salary], [p(10, "2027-01-02")], "2027-02-01");
    expect(pos.state).toBe("inactive");
    if (pos.state === "inactive") expect(pos.lastEnded?.id).toBe("salary");
  });

  it("supports a single-day addition", () => {
    const day = e("day", 500, "2027-01-01", "2027-01-01");
    const pos = cashPosition([day], [p(200, "2027-01-01")], "2027-01-01");
    if (pos.state !== "active") throw new Error("expected active");
    expect(pos.cashInHand).toBe(300);
    expect(pos.daysLeft).toBe(1);
    expect(cashPosition([day], [], "2027-01-02").state).toBe("inactive");
  });

  it("reports an upcoming addition when nothing is active yet", () => {
    const pos = cashPosition([salary], [], "2026-12-30");
    expect(pos.state).toBe("inactive");
    if (pos.state === "inactive") expect(pos.upcoming?.id).toBe("salary");
  });

  it("chains separate overlapping periods into one window", () => {
    const a = e("a", 100, "2027-01-01", "2027-01-10");
    const b = e("b", 100, "2027-01-08", "2027-01-20");
    const c = e("c", 100, "2027-01-19", "2027-01-31");
    expect(activeCashWindow([a, b, c], "2027-01-25")).toMatchObject({ from: "2027-01-01", to: "2027-01-31" });
    expect(activeCashWindow([a, b, c], "2027-01-25")!.entries).toHaveLength(3);
  });

  it("builds a daily balance series that never goes below 0", () => {
    const pos = cashPosition([salary], [p(20000, "2027-01-02"), p(9000, "2027-01-03")], "2027-01-04");
    const series = cashBalanceSeries(pos, [p(20000, "2027-01-02"), p(9000, "2027-01-03")], "2027-01-04");
    expect(series.map((s) => s.total)).toEqual([25000, 5000, 0, 0]);
  });
});

describe("transfers between accounts", () => {
  const salary = { ...e("salary", 10000, "2027-01-01", "2027-01-31"), sourceType: "BANK" as const, bankName: "SBI" };
  const out = { ...e("t-out", -3000, "2027-01-05", "2027-01-05", "Transfer to Cash in hand"), sourceType: "BANK" as const, bankName: "SBI", transferId: "t1" };
  const into = { ...e("t-in", 3000, "2027-01-05", "2027-01-05", "Transfer from SBI"), sourceType: "CASH" as const, bankName: null, transferId: "t1" };
  const cashSpend = { amount: 500, expenseDate: "2027-01-06", sourceType: "CASH" as const, bankName: null };

  it("moves money between accounts without changing the combined balance", () => {
    const pos = cashPosition([salary, out, into], [cashSpend], "2027-01-10");
    if (pos.state !== "active") throw new Error("expected active");
    expect(pos.added).toBe(10000);
    expect(pos.balance).toBe(9500);
    const rows = balancesBySource(pos, [cashSpend]);
    const cash = rows.find((r) => r.key === "cash")!;
    const sbi = rows.find((r) => r.key === "bank:sbi")!;
    expect(cash).toMatchObject({ added: 0, transferredIn: 3000, transferredOut: 0, spent: 500, balance: 2500 });
    expect(sbi).toMatchObject({ added: 10000, transferredIn: 0, transferredOut: 3000, spent: 0, balance: 7000 });
  });

  it("never starts a period on its own", () => {
    expect(cashPosition([out, into], [], "2027-01-05")).toEqual({ state: "none" });
    const ended = { ...salary, endDate: "2027-01-03" };
    expect(cashPosition([ended, out, into], [], "2027-01-05").state).toBe("inactive");
  });
});

describe("funds check", () => {
  const salary = { ...e("salary", 1000, "2027-01-01", "2027-01-31"), sourceType: "CASH" as const, bankName: null };
  const points = [{ id: "x1", amount: 600, expenseDate: "2027-01-02" }];
  const pos = cashPosition([salary], points, "2027-01-10");

  it("reports the account that would go below 0", () => {
    const s = fundsShortfalls(pos, points, [{ amount: 500, expenseDate: "2027-01-10", sourceType: "CASH", bankName: null }]);
    expect(s).toEqual([{ key: "cash", label: "Cash in hand", available: 400, needed: 500, short: 100 }]);
  });

  it("is fine when there is enough", () => {
    expect(fundsShortfalls(pos, points, [{ amount: 400, expenseDate: "2027-01-10" }])).toEqual([]);
  });

  it("treats a bank with no money added as empty", () => {
    const s = fundsShortfalls(pos, points, [{ amount: 1, expenseDate: "2027-01-10", sourceType: "BANK", bankName: "HDFC" }]);
    expect(s[0]).toMatchObject({ label: "HDFC", available: 0, short: 1 });
  });

  it("gives back the amount of the expense being edited", () => {
    expect(fundsShortfalls(pos, points, [{ amount: 1000, expenseDate: "2027-01-02" }], { replacing: "x1" })).toEqual([]);
  });

  it("skips expenses outside the period, and accounts with no period", () => {
    expect(fundsShortfalls(pos, points, [{ amount: 9999, expenseDate: "2026-12-31" }])).toEqual([]);
    expect(fundsShortfalls({ state: "none" }, [], [{ amount: 9999, expenseDate: "2027-01-10" }])).toEqual([]);
  });
});
