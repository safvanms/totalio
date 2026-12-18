import { planEmiReminders, MAX_REMINDERS } from "../emi-reminder-plan";
import type { Emi } from "@/lib/types";

const money = (n: number) => `₹${n}`;

const emi = (over: Partial<Emi> = {}): Emi => ({
  id: "e1",
  kind: "EMI",
  name: "Bike loan",
  amount: 2500,
  startMonth: "2027-01",
  endMonth: "2027-06",
  dueDay: 5,
  remindDays: 5,
  categoryId: null,
  sourceType: "CASH",
  bankName: null,
  note: null,
  closedAt: null,
  payments: [],
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
  ...over,
});

describe("planEmiReminders", () => {
  const now = new Date(2026, 11, 20, 12, 0); // 20 Dec 2026, noon

  it("reminds each day from the first reminder day to the due date, plus one overdue nudge", () => {
    const plan = planEmiReminders([emi()], now, money).filter((p) => p.month === "2027-01");
    expect(plan.map((p) => p.at.getDate())).toEqual([1, 2, 3, 4, 5, 6]);
    expect(plan.every((p) => p.at.getHours() === 9)).toBe(true);
    expect(plan[0].title).toBe("Bike loan EMI due in 4 days");
    expect(plan[0].body).toBe("₹2500 due on 5 Jan. Tap to mark it paid.");
    expect(plan[4].title).toBe("Bike loan EMI due today");
    expect(plan[5].title).toBe("Bike loan EMI is overdue");
    expect(plan[0].id.startsWith("emi:e1:2027-01:")).toBe(true);
    expect(plan[0].url).toBe("/budgets?emi=e1&month=2027-01");
  });

  it("stays within the next 35 days and skips times already passed", () => {
    const plan = planEmiReminders([emi()], now, money);
    const limit = now.getTime() + 35 * 86_400_000;
    expect(plan.length).toBeGreaterThan(0);
    expect(plan.every((p) => p.at.getTime() > now.getTime() && p.at.getTime() <= limit)).toBe(true);
    expect(plan.some((p) => p.month === "2027-02")).toBe(false);
  });

  it("skips paid instalments, finished EMIs and rows not yet synced", () => {
    const paid = emi({ payments: [{ id: "p", month: "2027-01", paidOn: "2027-01-02", expenseId: null, createdAt: "" }] });
    expect(planEmiReminders([paid], now, money)).toEqual([]);
    expect(planEmiReminders([emi({ closedAt: "2026-12-10T00:00:00.000Z" })], now, money)).toEqual([]);
    expect(planEmiReminders([emi({ id: "local_abc" })], now, money)).toEqual([]);
  });

  it("plans monthly bills with no end, without adding EMI to the name", () => {
    const plan = planEmiReminders([emi({ kind: "BILL", name: "House rent", endMonth: null, startMonth: "2026-12", dueDay: 1, remindDays: 1 })], now, money);
    expect(plan.map((p) => p.title)).toContain("House rent due today");
    expect(plan.filter((p) => p.title === "House rent due today").length).toBe(1);
  });

  it("never plans more than the phone can hold", () => {
    const many = Array.from({ length: 30 }, (_, i) => emi({ id: `e${i}`, remindDays: 10 }));
    expect(planEmiReminders(many, now, money).length).toBe(MAX_REMINDERS);
  });
});
