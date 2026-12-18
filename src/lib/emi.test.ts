import { describe, expect, it } from "vitest";
import { dueDateOf, dueReminders, emiExpenseTitle, emiSummary, endMonthFor, endMonthForRemaining, firstMonthFor } from "./emi";
import { bookTotals, partyBalance, phoneDigits, sortParties } from "./party";

const emi = (over: Partial<Parameters<typeof emiSummary>[0]> & { id?: string } = {}) => ({
  id: "e1",
  kind: "EMI" as const,
  amount: 2500,
  startMonth: "2027-01",
  endMonth: "2027-05",
  dueDay: 5,
  remindDays: 5,
  closedAt: null,
  payments: [] as { month: string }[],
  ...over,
});

describe("EMI schedule", () => {
  it("clamps the due day to short months", () => {
    expect(dueDateOf("2027-02", 31)).toBe("2027-02-28");
    expect(dueDateOf("2028-02", 30)).toBe("2028-02-29");
    expect(dueDateOf("2027-01", 5)).toBe("2027-01-05");
  });

  it("starts this month when the due date is still ahead, else next month", () => {
    expect(firstMonthFor(5, "2026-12-03")).toBe("2026-12");
    expect(firstMonthFor(5, "2026-12-05")).toBe("2026-12");
    expect(firstMonthFor(5, "2026-12-18")).toBe("2027-01");
    expect(endMonthFor("2027-01", 5)).toBe("2027-05");
  });

  it("is quiet before the reminder period", () => {
    const s = emiSummary(emi(), "2026-12-30");
    expect(s.due).toEqual([]);
    expect(s.remaining).toBe(5);
    expect(s.leftAmount).toBe(12500);
    expect(s.current?.month).toBe("2027-01");
  });

  it("reminds from remindDays before the due date, then shows overdue", () => {
    expect(emiSummary(emi(), "2026-12-31").due).toEqual([]);
    expect(emiSummary(emi(), "2027-01-01").due[0]).toMatchObject({ month: "2027-01", state: "reminder", daysLeft: 4 });
    expect(emiSummary(emi(), "2027-01-05").due[0]).toMatchObject({ state: "today", daysLeft: 0 });
    expect(emiSummary(emi(), "2027-01-07").due[0]).toMatchObject({ state: "overdue", daysLeft: -2 });
  });

  it("stops reminding once paid, and completes after the last month", () => {
    const paidJan = emi({ payments: [{ month: "2027-01" }] });
    expect(emiSummary(paidJan, "2027-01-03").due).toEqual([]);
    expect(emiSummary(paidJan, "2027-01-03")).toMatchObject({ paidCount: 1, remaining: 4, leftAmount: 10000 });
    const all = emi({ payments: ["2027-01", "2027-02", "2027-03", "2027-04", "2027-05"].map((month) => ({ month })) });
    expect(emiSummary(all, "2027-05-20")).toMatchObject({ completed: true, current: null, remaining: 0 });
  });

  it("closed early: nothing left, no reminders", () => {
    const s = emiSummary(emi({ closedAt: "2027-02-10T00:00:00.000Z" }), "2027-03-02");
    expect(s).toMatchObject({ completed: true, remaining: 0, leftAmount: 0, due: [] });
  });

  it("bills have no end and remind every month", () => {
    const bill = emi({ kind: "BILL", endMonth: null, startMonth: "2026-11", payments: [{ month: "2026-11" }, { month: "2026-12" }] });
    const s = emiSummary(bill, "2027-01-02");
    expect(s.totalCount).toBeNull();
    expect(s.due[0]).toMatchObject({ month: "2027-01", state: "reminder" });
  });

  it("editing months left counts from the oldest unpaid instalment", () => {
    const e = emi({ payments: [{ month: "2027-01" }, { month: "2027-02" }] });
    expect(endMonthForRemaining(e, 1, "2027-02-20")).toBe("2027-03");
    expect(endMonthForRemaining(e, 4, "2027-02-20")).toBe("2027-06");
  });

  it("sorts reminders most urgent first", () => {
    const a = emi({ id: "a", dueDay: 3 });
    const b = emi({ id: "b", dueDay: 1 });
    expect(dueReminders([a, b], "2027-01-02").map((r) => r.emi.id)).toEqual(["b", "a"]);
  });

  it("names the expense", () => {
    expect(emiExpenseTitle({ kind: "EMI", name: "Bike loan" }, "2027-01")).toBe("Bike loan EMI · Jan 2027");
    expect(emiExpenseTitle({ kind: "EMI", name: "Phone EMI" }, "2027-01")).toBe("Phone EMI · Jan 2027");
    expect(emiExpenseTitle({ kind: "BILL", name: "Rent" }, "2027-01")).toBe("Rent · Jan 2027");
  });
});

describe("Money book", () => {
  const e = (kind: "CREDIT" | "PAYMENT", amount: number, date = "2026-12-01") => ({ kind, amount, date });

  it("balance = credit − payments; overpaying leaves an advance", () => {
    expect(partyBalance([e("CREDIT", 500), e("PAYMENT", 200.1)]).balance).toBe(299.9);
    expect(partyBalance([e("CREDIT", 500), e("PAYMENT", 700)]).balance).toBe(-200);
  });

  it("totals what is owed and the advances apart", () => {
    const t = bookTotals([{ entries: [e("CREDIT", 500)] }, { entries: [e("CREDIT", 100), e("PAYMENT", 150)] }, { entries: [] }]);
    expect(t).toEqual({ owed: 500, advance: 50, open: 1 });
  });

  it("lists who owes most first, then advances, then settled", () => {
    const p = (name: string, entries: ReturnType<typeof e>[]) => ({ name, entries, updatedAt: "" });
    const list = sortParties([p("Settled", []), p("Small", [e("CREDIT", 10)]), p("Advance", [e("PAYMENT", 5)]), p("Big", [e("CREDIT", 900)])]);
    expect(list.map((x) => x.name)).toEqual(["Big", "Small", "Advance", "Settled"]);
  });

  it("formats phone numbers for links", () => {
    expect(phoneDigits("98470 12345")).toBe("919847012345");
    expect(phoneDigits("+44 7700 900123")).toBe("447700900123");
    expect(phoneDigits("")).toBeNull();
  });
});
