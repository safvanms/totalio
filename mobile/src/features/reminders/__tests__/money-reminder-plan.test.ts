import { planBookReminders, planLoanReminders, planSavingReminders, MAX_LOAN } from "../money-reminder-plan";
import type { CashEntry, LoanEntry, Party, Saving } from "@/lib/types";

const money = (n: number) => `₹${n}`;
const stamp = "2026-12-01T00:00:00.000Z";

const saving = (over: Partial<Saving> = {}): Saving => ({
  id: "s1", name: "Goa trip", icon: "plane", color: "#000", target: 12000, targetDate: null, monthly: 2000, note: null, createdAt: stamp, updatedAt: stamp, ...over,
});
const putIn = (amount: number, date: string, savingId = "s1"): CashEntry =>
  ({ id: `c${date}${amount}`, title: "To savings", amount: -amount, sourceType: "CASH", bankName: null, startDate: date, endDate: date, note: null, transferId: "t", savingId, createdAt: stamp, updatedAt: stamp }) as CashEntry;
const loan = (over: Partial<LoanEntry> = {}): LoanEntry => ({
  id: "l1", type: "LENT", person: "Rahul", amount: 2000, repaid: 0, outstanding: 2000, settled: false, loanDate: "2026-12-01", dueDate: "2027-01-05", note: null, createdAt: stamp, updatedAt: stamp, ...over,
});

describe("planSavingReminders", () => {
  const now = new Date(2026, 11, 10, 12, 0); // 10 Dec 2026, noon

  it("nudges on the 20th while this month's amount isn't in, and on the 1st of next month", () => {
    const plan = planSavingReminders([saving()], [], now, money);
    expect(plan.map((p) => [p.at.getDate(), p.at.getMonth(), p.at.getHours()])).toEqual([[20, 11, 19], [1, 0, 10]]);
    expect(plan[0].title).toBe("₹2000 left for Goa trip");
    expect(plan[1].body).toContain("₹2000");
    expect(plan.every((p) => p.url === "/budgets?section=savings")).toBe(true);
  });

  it("skips this month once the monthly amount is in, and skips reached goals", () => {
    expect(planSavingReminders([saving()], [putIn(2000, "2026-12-05")], now, money).map((p) => p.at.getDate())).toEqual([1]);
    expect(planSavingReminders([saving()], [putIn(12000, "2026-12-05")], now, money)).toEqual([]);
  });

  it("reminds 14 and 3 days before the target date", () => {
    const plan = planSavingReminders([saving({ monthly: null, targetDate: "2026-12-31" })], [], now, money);
    const target = plan.filter((p) => p.id.includes(":target:"));
    expect(target.map((p) => p.at.getDate())).toEqual([17, 28]);
    expect(target[0].title).toBe("2 weeks left for Goa trip");
  });
});

describe("planLoanReminders", () => {
  const now = new Date(2026, 11, 20, 12, 0);

  it("reminds before, on and after the due date, worded for who owes whom", () => {
    const plan = planLoanReminders([loan()], now, money);
    expect(plan.map((p) => p.at.getDate())).toEqual([2, 4, 5, 6, 12, 19]);
    expect(plan[0].title).toBe("Rahul owes you ₹2000");
    expect(plan[0].body).toBe("Due in 3 days (5 Jan).");
    expect(plan[3].title).toBe("Overdue: Rahul owes you ₹2000");
    const borrowed = planLoanReminders([loan({ type: "BORROWED", person: "Ameen" })], now, money);
    expect(borrowed[0].title).toBe("You owe Ameen ₹2000");
  });

  it("leaves out settled loans, ones without a date and unsynced ones; caps the count", () => {
    expect(planLoanReminders([loan({ settled: true }), loan({ dueDate: null }), loan({ id: "local_1" }), loan({ outstanding: 0 })], now, money)).toEqual([]);
    const many = Array.from({ length: 10 }, (_, i) => loan({ id: `l${i}` }));
    expect(planLoanReminders(many, now, money).length).toBe(MAX_LOAN);
  });
});

describe("planBookReminders", () => {
  const now = new Date(2026, 11, 20, 12, 0); // a Sunday
  const party = (book: "IN" | "OUT", credit: number, paid = 0): Party =>
    ({
      id: `${book}${credit}`, book, name: "X", phone: null, note: null, createdAt: stamp, updatedAt: stamp,
      entries: [
        { id: "e1", kind: "CREDIT", amount: credit, date: "2026-12-01" },
        ...(paid ? [{ id: "e2", kind: "PAYMENT", amount: paid, date: "2026-12-02" }] : []),
      ],
    }) as unknown as Party;

  it("tells what customers owe on the next two Mondays", () => {
    const plan = planBookReminders([party("IN", 5000), party("IN", 3000, 1000), party("OUT", 800)], now, money);
    expect(plan.map((p) => [p.at.getDay(), p.at.getDate()])).toEqual([[1, 21], [1, 28]]);
    expect(plan[0].title).toBe("Credit Book: ₹7000 to collect");
    expect(plan[0].body).toBe("2 customers still owe you. Tap to send a reminder. You owe suppliers ₹800.");
  });

  it("says nothing when everything is settled", () => {
    expect(planBookReminders([party("IN", 500, 500)], now, money)).toEqual([]);
    expect(planBookReminders([], now, money)).toEqual([]);
  });
});
