import { describe, expect, it } from "vitest";
import { incomeExpense, incomeExpenseTables, usage } from "./income-expense";
import { normalLeaves } from "./formula";

const L = (id: string, code: string, extra: Partial<{ type: "NORMAL" | "CALCULATED"; formula: unknown }> = {}) =>
  ({ id, code, name: `Ledger ${code}`, type: "NORMAL", formula: null, color: "#000", icon: "tag", ...extra }) as never;
const ledgers = [
  L("a", "C1"),
  L("b", "C2"),
  L("s", "C3", { type: "CALCULATED", formula: [{ kind: "category", categoryId: "a" }, { kind: "operator", op: "+" }, { kind: "category", categoryId: "b" }] }),
];
const range = { from: "2026-12-01", to: "2026-12-31" };

describe("incomeExpense", () => {
  const cash = [
    { id: "1", title: "Sales", amount: 10000, startDate: "2026-12-01", note: null, sourceType: "BANK" as const, bankName: "HDFC" },
    { id: "2", title: "Counter", amount: 2000, startDate: "2026-12-05", note: null, sourceType: "CASH" as const, bankName: null },
    { id: "3", title: "Old", amount: 999, startDate: "2026-11-30", note: null, sourceType: "CASH" as const, bankName: null },
    { id: "t1", title: "Transfer", amount: -1000, startDate: "2026-12-06", note: null, sourceType: "BANK" as const, bankName: "HDFC", transferId: "x" },
    { id: "t2", title: "Transfer", amount: 1000, startDate: "2026-12-06", note: null, sourceType: "CASH" as const, bankName: null, transferId: "x" },
    { id: "v", title: "Emergency", amount: -500, startDate: "2026-12-07", note: null, sourceType: "BANK" as const, bankName: "HDFC", savingId: "sv" },
  ];
  const points = [
    { id: "p1", categoryId: "a", particular: "Person A", amount: 3000, expenseDate: "2026-12-10", sourceType: "CASH" as const, bankName: null },
    { id: "p2", categoryId: "b", particular: "Person B", amount: 1500.5, expenseDate: "2026-12-11", sourceType: "BANK" as const, bankName: "HDFC" },
  ];
  const s = incomeExpense(cash, points, ledgers, range);

  it("totals the period only", () => {
    expect(s.income).toBe(12000);
    expect(s.expenses).toBe(4500.5);
    expect(s.net).toBe(7499.5);
    expect(s.saved).toBe(500);
    expect(s.left).toBe(6999.5);
  });

  it("splits by account, transfers adding up to 0", () => {
    const cashRow = s.accounts.find((a) => a.sourceType === "CASH")!;
    const bank = s.accounts.find((a) => a.sourceType === "BANK")!;
    expect(cashRow).toMatchObject({ moneyIn: 2000, transferIn: 1000, spent: 3000, net: 0 });
    expect(bank).toMatchObject({ moneyIn: 10000, transferOut: 1000, saved: 500, spent: 1500.5, net: 6999.5 });
    expect(s.accounts.reduce((t, a) => t + a.net, 0)).toBe(s.left);
  });

  it("works out grouped ledgers like a single ledger", () => {
    expect(s.groups).toEqual([expect.objectContaining({ code: "C3", value: 4500.5, entries: 2, formula: "C1 + C2" })]);
    expect(normalLeaves(ledgers as never, "s").sort()).toEqual(["a", "b"]);
  });

  it("lists entries newest first and builds the download tables", () => {
    expect(s.lines.map((l) => l.id)).toEqual(["p2", "p1", "v", "2", "1"]);
    const t = incomeExpenseTables(s, "Dec 2026", (k) => k);
    expect(t.map((x) => x.title)).toEqual(["Summary", "Accounts", "Ledger-wise expenses", "Grouped ledgers", "All entries"]);
    expect(t[4].rows[0]).toMatchObject({ date: "2026-12-01", in: 10000 });
  });
});

describe("usage", () => {
  it("gives the spent share, percent and tone for the bars", () => {
    expect(usage(61000, 9405)).toMatchObject({ pct: 15, tone: "ok" });
    expect(usage(1000, 900)).toMatchObject({ pct: 90, tone: "warn" });
    expect(usage(1000, 1200)).toMatchObject({ pct: 120, tone: "over" });
    expect(usage(0, 50)).toMatchObject({ pct: 100, tone: "over" });
    expect(usage(0, 0)).toMatchObject({ pct: 0, tone: "ok" });
  });
});
