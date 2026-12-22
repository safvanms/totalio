import { describe, expect, it } from "vitest";
import {
  authToken,
  createVault,
  decryptRecord,
  encryptRecord,
  importDataKey,
  isRecoveryKeyShape,
  newRecordId,
  unlockWithPassphrase,
  unlockWithRecoveryKey,
  wrapWithNewRecoveryKey,
  wrapWithPassphrase,
} from "./crypto";
import { decryptAll, expenseSecret, sealExpense, sealCategory, type RawVaultData, type PlainData } from "./records";
import { categoriesWithTotals, expensePoints, listExpenses, sortLoans } from "./local";
import { planImport } from "./import";
import type { Category, Expense, LoanEntry } from "@/lib/types";
import type { Backup } from "@/lib/validation";

const FAST = 1_000; // PBKDF2 rounds for tests only (the app uses 600,000)

describe("vault keys", () => {
  it("unlocks with the passphrase and with the recovery key, to the same key", async () => {
    const v = await createVault("correct horse battery", FAST);
    const a = await unlockWithPassphrase(v.meta, "correct horse battery");
    const b = await unlockWithRecoveryKey(v.meta, v.recoveryKey.toLowerCase().replace(/-/g, " "));
    expect(Buffer.from(a).equals(Buffer.from(v.raw))).toBe(true);
    expect(Buffer.from(b).equals(Buffer.from(v.raw))).toBe(true);
    expect(isRecoveryKeyShape(v.recoveryKey)).toBe(true);
  });

  it("refuses a wrong passphrase or recovery key", async () => {
    const v = await createVault("correct horse battery", FAST);
    await expect(unlockWithPassphrase(v.meta, "Correct horse battery")).rejects.toThrow("WRONG_SECRET");
    const other = await createVault("x".repeat(12), FAST);
    await expect(unlockWithRecoveryKey(v.meta, other.recoveryKey)).rejects.toThrow("WRONG_SECRET");
  });

  it("a new passphrase or recovery key opens the same data key; the old recovery key stops working", async () => {
    const v = await createVault("first passphrase", FAST);
    const re = await wrapWithPassphrase(v.raw, "second passphrase", FAST);
    const meta2 = { ...v.meta, ...re };
    expect(Buffer.from(await unlockWithPassphrase(meta2, "second passphrase")).equals(Buffer.from(v.raw))).toBe(true);
    await expect(unlockWithPassphrase(meta2, "first passphrase")).rejects.toThrow("WRONG_SECRET");
    const rk = await wrapWithNewRecoveryKey(v.raw);
    const meta3 = { ...meta2, recoverySalt: rk.recoverySalt, recoveryWrapped: rk.recoveryWrapped };
    expect(Buffer.from(await unlockWithRecoveryKey(meta3, rk.recoveryKey)).equals(Buffer.from(v.raw))).toBe(true);
    await expect(unlockWithRecoveryKey(meta3, v.recoveryKey)).rejects.toThrow("WRONG_SECRET");
  });

  it("the auth token is stable for a key and never equals the key", async () => {
    const v = await createVault("a passphrase here", FAST);
    expect(await authToken(v.raw)).toBe(v.meta.authToken);
    expect(v.meta.authToken).not.toBe(Buffer.from(v.raw).toString("base64"));
  });
});

describe("sealed records", () => {
  it("round-trips, hides the plain text, and can't be moved to another row", async () => {
    const key = await importDataKey((await createVault("a passphrase here", FAST)).raw);
    const id = newRecordId();
    const secret = { particular: "Rent – March", amount: 25000.5, description: null, notes: "paid by UPI", sourceType: "BANK", bankName: "SBI" };
    const sealed = await encryptRecord(key, "expense", id, secret);
    expect(sealed.startsWith("v1.")).toBe(true);
    expect(sealed).not.toContain("Rent");
    expect(await decryptRecord(key, "expense", id, sealed)).toEqual(secret);
    await expect(decryptRecord(key, "expense", newRecordId(), sealed)).rejects.toThrow();
    await expect(decryptRecord(key, "cash", id, sealed)).rejects.toThrow();
    // Same value twice gives different ciphertexts (random IV).
    expect(await encryptRecord(key, "expense", id, secret)).not.toBe(sealed);
  });

  it("client row ids match what the server accepts", () => {
    for (let i = 0; i < 50; i++) expect(newRecordId()).toMatch(/^[a-z0-9]{20,40}$/);
  });
});

/* Fixtures ------------------------------------------------------------- */

const at = (d: string) => `${d}T10:00:00.000Z`;
function cat(id: string, code: string, name: string, extra: Partial<Category> = {}): Category {
  return {
    id,
    code,
    name,
    description: null,
    color: "#7c3aed",
    icon: "tag",
    type: "NORMAL",
    formula: null,
    createdAt: at(`2026-01-0${code.slice(1)}`),
    updatedAt: at("2026-01-01"),
    expenseCount: 0,
    total: 0,
    dependentIds: [],
    ...extra,
  };
}
function exp(id: string, categoryId: string, particular: string, amount: number, date: string): Expense {
  return { id, categoryId, particular, amount, expenseDate: date, description: null, notes: null, sourceType: "CASH", bankName: null, createdAt: at(date), updatedAt: at(date) };
}
const data: PlainData = {
  categories: [
    cat("c1", "C1", "Rent"),
    cat("c2", "C2", "Salaries"),
    cat("c3", "C3", "Fixed costs", { type: "CALCULATED", formula: [{ kind: "category", categoryId: "c1" }, { kind: "operator", op: "+" }, { kind: "category", categoryId: "c2" }] as Category["formula"] }),
  ],
  expenses: [
    exp("e1", "c1", "Shop rent", 20000, "2026-11-01"),
    exp("e2", "c2", "Staff A salary", 15000.25, "2026-11-05"),
    exp("e3", "c2", "Staff B salary", 12000.1, "2026-11-05"),
    exp("e4", "c1", "Godown rent", 5000, "2026-12-01"),
  ],
  cash: [],
  loans: [],
  budgets: [],
  emis: [],
  parties: [],
  savings: [],
  invoices: [],
};

describe("in-browser queries", () => {
  it("totals, counts and dependents per category, in creation order", () => {
    const cats = categoriesWithTotals(data);
    expect(cats.map((c) => [c.code, c.total, c.expenseCount])).toEqual([
      ["C1", 25000, 2],
      ["C2", 27000.35, 2],
      ["C3", 0, 0],
    ]);
    expect(cats[0].dependentIds).toEqual(["c3"]);
  });

  it("filters, sorts, pages and sums like the server", () => {
    const r = listExpenses(data, { q: "salary", sort: "amount", order: "desc", pageSize: 1, page: 2 });
    expect(r.total).toBe(2);
    expect(r.pageCount).toBe(2);
    expect(r.sum).toBe(27000.35);
    expect(r.items.map((e) => e.id)).toEqual(["e3"]);
    const byCat = listExpenses(data, { sort: "category", order: "asc", from: "2026-11-01", to: "2026-11-30", min: 15000 });
    expect(byCat.items.map((e) => e.id)).toEqual(["e1", "e2"]);
  });

  it("points in a range, oldest first", () => {
    expect(expensePoints(data, { from: "2026-11-02", to: null }).map((p) => p.id)).toEqual(["e2", "e3", "e4"]);
  });

  it("open loans before settled ones", () => {
    const loan = (id: string, settled: boolean, date: string): LoanEntry => ({
      id, type: "LENT", person: "A", amount: 10, repaid: settled ? 10 : 0, outstanding: settled ? 0 : 10, settled, loanDate: date, dueDate: null, note: null, createdAt: at(date), updatedAt: at(date),
    });
    expect(sortLoans({ ...data, loans: [loan("l1", true, "2026-12-01"), loan("l2", false, "2026-10-01"), loan("l3", false, "2026-11-01")] }).map((l) => l.id)).toEqual(["l3", "l2", "l1"]);
  });

  it("decrypts sealed rows and keeps not-yet-encrypted rows as they are", async () => {
    const key = await importDataKey((await createVault("a passphrase here", FAST)).raw);
    const [plainExp, sealedExp] = data.expenses;
    const raw: RawVaultData = {
      categories: [
        { ...data.categories[0], name: "", enc: await sealCategory(key, "c1", { name: "Rent", description: "Shop" }) },
        { ...data.categories[1], enc: null },
      ],
      expenses: [
        { ...plainExp, enc: null },
        { ...sealedExp, particular: "", amount: 0, enc: await sealExpense(key, sealedExp.id, expenseSecret(sealedExp)) },
      ],
      cash: [],
      loans: [],
    };
    const out = await decryptAll(key, raw);
    expect(out.categories.map((c) => [c.name, c.description])).toEqual([["Rent", "Shop"], ["Salaries", null]]);
    expect(out.expenses.map((e) => [e.particular, e.amount])).toEqual([["Shop rent", 20000], ["Staff A salary", 15000.25]]);
    expect(out.expenses.every((e) => !("enc" in e))).toBe(true);
  });
});

describe("import planning (encrypted accounts)", () => {
  const today = new Date().toISOString().slice(0, 10);
  const file: Backup = {
    app: "totalio",
    version: 1,
    exportedAt: at(today),
    categories: [
      { id: "f1", code: "C1", name: "rent", color: "#7c3aed", icon: "tag", type: "NORMAL", formula: null },
      { id: "f9", code: "C2", name: "Electricity", color: "#7c3aed", icon: "tag", type: "NORMAL", formula: null },
    ],
    expenses: [
      { categoryId: "f1", particular: "Shop rent", amount: 20000, expenseDate: "2026-11-01" },
      { categoryId: "f9", particular: "EB bill", amount: 1800, expenseDate: today },
      { categoryId: "f9", particular: "Old bill", amount: 900, expenseDate: "2020-01-01" },
    ],
  };

  it("merge matches ledgers by name, skips entries already there, gives new ledgers a free code", () => {
    const p = planImport(file, "merge", data);
    expect(p.result).toMatchObject({ mode: "merge", categoriesMatched: 1, categoriesCreated: 1, expenses: 1, expensesSkipped: 1, olderLeftOut: 1 });
    expect(p.categories[0].code).toBe("C4");
    expect(p.expenses[0]).toMatchObject({ particular: "EB bill", categoryId: p.categories[0].id });
  });

  it("replace gives every row a fresh id and remaps formulas", () => {
    const withFormula: Backup = {
      ...file,
      categories: [...file.categories, { id: "f3", code: "C3", name: "Bills", color: "#7c3aed", icon: "calculator", type: "CALCULATED", formula: [{ id: "t1", kind: "category", categoryId: "f9" }] }],
    };
    const p = planImport(withFormula, "replace", data);
    const newF9 = p.categories.find((c) => c.code === "C2")!.id;
    expect(newF9).not.toBe("f9");
    expect(p.categories.find((c) => c.code === "C3")!.formula).toEqual([{ id: "t1", kind: "category", categoryId: newF9 }]);
    expect(p.result).toMatchObject({ mode: "replace", categories: 3, expenses: 2, olderLeftOut: 1 });
  });

  it("rejects a broken file", () => {
    expect(() => planImport({ ...file, expenses: [{ categoryId: "nope", particular: "x", amount: 1, expenseDate: today }] }, "merge", data)).toThrow(/invalid category/);
  });
});
