/*
 * Importing a data file into an end-to-end encrypted account.
 *
 * The server can't read the account's data, so it can't match a file against
 * it. This does in the browser exactly what server/backup.ts does for plain
 * accounts (same checks, same replace/merge rules, same 13-month window), then
 * seals every row and sends it to /api/vault/import in parts.
 */
import { api } from "@/lib/api-client";
import { buildGraph, findCycleFrom, parseFormula, referencedCategoryIds } from "@/lib/formula";
import type { FormulaToken } from "@/lib/formula/tokens";
import { isValidDateKey, latestTodayKey, retentionCutoffKey } from "@/lib/dates";
import { MAX_AMOUNT, roundMoney, toMinor } from "@/lib/money";
import { isValidCashAmount } from "@/lib/cash";
import { ICON_NAMES } from "@/lib/constants";
import { normalizeSource } from "@/lib/sources";
import { dashboardPrefsSchema, type Backup } from "@/lib/validation";
import type { Settings } from "@/lib/types";
import { newRecordId } from "./crypto";
import { sealCash, sealCategory, sealExpense, sealLoan, type PlainData } from "./records";

export interface VaultImportResult {
  mode: "replace" | "merge";
  categories?: number;
  expenses?: number;
  cash?: number;
  settings?: boolean;
  categoriesCreated?: number;
  categoriesMatched?: number;
  expensesSkipped?: number;
  olderLeftOut?: number;
}

const HEX = /^#[0-9a-fA-F]{6}$/;
const fixColor = (c: string) => (HEX.test(c) ? c : "#64748b");
const fixIcon = (i: string, type: string) => (ICON_NAMES.includes(i) ? i : type === "CALCULATED" ? "calculator" : "tag");
const isoOrUndefined = (s?: string) => {
  if (!s) return undefined;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
};
const fail = (msg: string): never => {
  throw new Error(msg);
};

/** Same checks as validateSelfContained / checkCash / checkLoans on the server. */
function validate(b: Backup) {
  const ids = new Set(b.categories.map((c) => c.id));
  const codes = new Set(b.categories.map((c) => c.code.toUpperCase()));
  const names = new Set(b.categories.map((c) => c.name.trim().toLowerCase()));
  if (ids.size !== b.categories.length || codes.size !== b.categories.length || names.size !== b.categories.length) {
    fail("The file contains duplicate categories (same ID, code or name).");
  }
  for (const c of b.categories) {
    if (!c.name.trim() || c.name.length > 60) fail(`Category "${c.name.slice(0, 30)}" has an invalid name.`);
    if (!/^C\d{1,6}$/i.test(c.code)) fail(`Category "${c.name}" has an invalid code.`);
  }
  const calcIds = new Set(b.categories.filter((c) => c.type === "CALCULATED").map((c) => c.id));
  for (const c of b.categories) {
    if (c.type === "CALCULATED" && c.formula?.length) {
      const p = parseFormula(c.formula as FormulaToken[]);
      if (!p.ok) fail(`Formula of "${c.name}" is invalid: ${p.error.message}`);
      for (const r of referencedCategoryIds(c.formula as FormulaToken[])) {
        if (!ids.has(r)) fail(`Formula of "${c.name}" references a category that isn't in the file.`);
      }
    }
  }
  const graph = buildGraph(b.categories.map((c) => ({ id: c.id, type: c.type, formula: (c.formula as FormulaToken[] | null) ?? null })));
  for (const id of calcIds) if (findCycleFrom(graph, id)) fail("The file contains circular formulas.");
  for (const e of b.expenses) {
    if (!ids.has(e.categoryId) || calcIds.has(e.categoryId)) fail(`Expense "${e.particular}" has an invalid category.`);
    if (!e.particular.trim() || e.particular.length > 120) fail(`Expense "${e.particular.slice(0, 30)}" has an invalid particular.`);
    if (!isValidDateKey(e.expenseDate)) fail(`Expense "${e.particular}" has an invalid date.`);
    if (!(e.amount > 0) || e.amount > MAX_AMOUNT) fail(`Expense "${e.particular}" has an invalid amount.`);
  }
  for (const c of b.cash ?? []) {
    const name = c.title.slice(0, 30);
    if (!c.title.trim() || c.title.length > 60) fail(`Cash entry "${name}" has an invalid name.`);
    if (!isValidCashAmount(c)) fail(`Cash entry "${name}" has an invalid amount.`);
    if (!isValidDateKey(c.startDate) || !isValidDateKey(c.endDate) || c.endDate < c.startDate) fail(`Cash entry "${name}" has invalid dates.`);
  }
  for (const l of b.loans ?? []) {
    const name = l.person.slice(0, 30);
    if (!l.person.trim() || l.person.length > 60) fail(`Borrow/lend entry "${name}" has an invalid name.`);
    if (!(l.amount > 0) || l.amount > MAX_AMOUNT) fail(`Borrow/lend entry "${name}" has an invalid amount.`);
    if ((l.repaid ?? 0) < 0 || (l.repaid ?? 0) > l.amount) fail(`Borrow/lend entry "${name}" has an invalid amount paid back.`);
    if (!isValidDateKey(l.loanDate) || (l.dueDate && !isValidDateKey(l.dueDate))) fail(`Borrow/lend entry "${name}" has an invalid date.`);
  }
}

/** Only the last 13 months up to today are kept (as on the server). */
function keepRecent(b: Backup) {
  const cutoff = retentionCutoffKey();
  const latest = latestTodayKey();
  const expenses = b.expenses.filter((e) => e.expenseDate >= cutoff && e.expenseDate <= latest);
  const cash = b.cash?.filter((c) => c.endDate >= cutoff && c.startDate <= latest);
  const olderLeftOut = b.expenses.length - expenses.length + ((b.cash?.length ?? 0) - (cash?.length ?? 0));
  return { b: { ...b, expenses, ...(b.cash ? { cash } : {}) }, olderLeftOut };
}

type NewCategory = { id: string; code: string; name: string; description: string | null; color: string; icon: string; type: "NORMAL" | "CALCULATED"; formula: FormulaToken[] | null; createdAt?: string };
type NewExpense = Backup["expenses"][number] & { id: string };
type NewCash = NonNullable<Backup["cash"]>[number] & { id: string };
type NewLoan = NonNullable<Backup["loans"]>[number] & { id: string };

interface Plan {
  categories: NewCategory[];
  expenses: NewExpense[];
  cash: NewCash[];
  loans: NewLoan[];
  result: VaultImportResult;
}

/** What to add (and, for replace, what replaces everything). Exported for tests. */
export function planImport(file: Backup, mode: "replace" | "merge", existing: PlainData): Plan {
  validate(file);
  const { b, olderLeftOut } = keepRecent(file);
  const idMap = new Map<string, string>();
  const remap = (tokens: FormulaToken[]) => tokens.map((t) => (t.kind === "category" ? { ...t, categoryId: idMap.get(t.categoryId) ?? t.categoryId } : t));
  const toNew = (c: Backup["categories"][number], code: string): NewCategory => ({
    id: idMap.get(c.id)!,
    code,
    name: c.name.trim(),
    description: c.description ?? null,
    color: fixColor(c.color),
    icon: fixIcon(c.icon, c.type),
    type: c.type,
    formula: c.type === "CALCULATED" && c.formula?.length ? remap(c.formula as FormulaToken[]) : null,
    createdAt: isoOrUndefined(c.createdAt),
  });
  const newExpense = (e: Backup["expenses"][number], categoryId: string): NewExpense => ({
    ...e,
    id: newRecordId(),
    categoryId,
    particular: e.particular.trim(),
    amount: roundMoney(e.amount),
    createdAt: isoOrUndefined(e.createdAt),
  });
  const newCash = (c: NonNullable<Backup["cash"]>[number]): NewCash => ({ ...c, id: newRecordId(), title: c.title.trim(), amount: roundMoney(c.amount), createdAt: isoOrUndefined(c.createdAt) });
  const newLoan = (l: NonNullable<Backup["loans"]>[number]): NewLoan => ({
    ...l,
    id: newRecordId(),
    person: l.person.trim(),
    amount: roundMoney(l.amount),
    repaid: roundMoney(l.repaid ?? 0),
    createdAt: isoOrUndefined(l.createdAt),
  });

  if (mode === "replace") {
    for (const c of b.categories) idMap.set(c.id, newRecordId());
    const categories = b.categories.map((c) => toNew(c, c.code.toUpperCase()));
    return {
      categories,
      expenses: b.expenses.map((e) => newExpense(e, idMap.get(e.categoryId)!)),
      cash: (b.cash ?? []).map(newCash),
      loans: (b.loans ?? []).map(newLoan),
      result: { mode: "replace", categories: categories.length, expenses: b.expenses.length, cash: b.cash?.length ?? 0, olderLeftOut },
    };
  }

  // Merge: categories matched by ID, then by name; the rest are created (new code if the file's is taken).
  const byId = new Map(existing.categories.map((c) => [c.id, c]));
  const byName = new Map(existing.categories.map((c) => [c.name.trim().toLowerCase(), c]));
  const usedCodes = new Set(existing.categories.map((c) => c.code.toUpperCase()));
  let maxCode = existing.categories.reduce((m, c) => Math.max(m, Number(/^C(\d+)$/.exec(c.code)?.[1] ?? 0)), 0);
  let matched = 0;
  const toCreate: Backup["categories"] = [];
  for (const c of b.categories) {
    const hit = byId.get(c.id) ?? byName.get(c.name.trim().toLowerCase());
    if (hit) {
      idMap.set(c.id, hit.id);
      matched++;
    } else toCreate.push(c);
  }
  for (const c of toCreate) idMap.set(c.id, newRecordId());
  const categories = toCreate.map((c) => {
    let code = c.code.toUpperCase();
    if (usedCodes.has(code)) code = `C${++maxCode}`;
    else maxCode = Math.max(maxCode, Number(/^C(\d+)$/.exec(code)?.[1] ?? 0));
    usedCodes.add(code);
    return toNew(c, code);
  });
  const all = [...existing.categories, ...categories];
  const graph = buildGraph(all.map((c) => ({ id: c.id, type: c.type, formula: c.formula })));
  for (const c of categories) if (findCycleFrom(graph, c.id)) fail("Merging would create circular formulas.");
  const calcIds = new Set(all.filter((c) => c.type === "CALCULATED").map((c) => c.id));

  // Expenses already present are skipped: by ID, or by (category, date, amount, particular) as a multiset.
  const sig = (catId: string, date: string, amount: number, particular: string) => `${catId}|${date}|${toMinor(amount)}|${particular.trim().toLowerCase()}`;
  const storedIds = new Set(existing.expenses.map((e) => e.id));
  const counts = new Map<string, number>();
  for (const e of existing.expenses) {
    const k = sig(e.categoryId, e.expenseDate, e.amount, e.particular);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const expenses: NewExpense[] = [];
  let skipped = 0;
  for (const e of b.expenses) {
    const catId = idMap.get(e.categoryId)!;
    if (calcIds.has(catId)) fail(`Expense "${e.particular}" belongs to a category that is calculated in your current data, so it can't hold expenses.`);
    if (e.id && storedIds.has(e.id)) {
      skipped++;
      continue;
    }
    const k = sig(catId, e.expenseDate, e.amount, e.particular);
    const n = counts.get(k) ?? 0;
    if (n > 0) {
      counts.set(k, n - 1);
      skipped++;
      continue;
    }
    expenses.push(newExpense(e, catId));
  }

  const skipSeen = <T>(have: T[], incoming: T[], key: (r: T) => string) => {
    const seen = new Map<string, number>();
    for (const r of have) seen.set(key(r), (seen.get(key(r)) ?? 0) + 1);
    return incoming.filter((r) => {
      const n = seen.get(key(r)) ?? 0;
      if (n > 0) {
        seen.set(key(r), n - 1);
        return false;
      }
      return true;
    });
  };
  const cashKey = (c: { title: string; amount: number; startDate: string; endDate: string }) =>
    `${c.title.trim().toLowerCase()}|${toMinor(c.amount)}|${c.startDate}|${c.endDate}`;
  const loanKey = (l: { type: string; person: string; amount: number; loanDate: string }) =>
    `${l.type}|${l.person.trim().toLowerCase()}|${toMinor(l.amount)}|${l.loanDate}`;
  const cash = skipSeen(existing.cash, b.cash ?? [], cashKey).map(newCash);
  const loans = skipSeen(existing.loans, b.loans ?? [], loanKey).map(newLoan);

  return {
    categories,
    expenses,
    cash,
    loans,
    result: {
      mode: "merge",
      categoriesCreated: categories.length,
      categoriesMatched: matched,
      expenses: expenses.length,
      expensesSkipped: skipped,
      cash: cash.length,
      olderLeftOut,
    },
  };
}

const PART = 800;

/** Seals the plan and sends it: categories (and the replace) first, then entries in parts. */
export async function importIntoVault(key: CryptoKey, file: Backup, mode: "replace" | "merge", existing: PlainData): Promise<VaultImportResult> {
  const plan = planImport(file, mode, existing);
  const categories = await Promise.all(
    plan.categories.map(async (c) => ({
      id: c.id,
      code: c.code,
      color: c.color,
      icon: c.icon,
      type: c.type,
      formula: c.formula,
      createdAt: c.createdAt,
      enc: await sealCategory(key, c.id, { name: c.name, description: c.description }),
    })),
  );
  const expenses = await Promise.all(
    plan.expenses.map(async (e) => ({
      id: e.id,
      categoryId: e.categoryId,
      expenseDate: e.expenseDate,
      createdAt: e.createdAt,
      enc: await sealExpense(key, e.id, {
        particular: e.particular,
        amount: e.amount,
        description: e.description ?? null,
        notes: e.notes ?? null,
        ...normalizeSource(e.sourceType, e.bankName),
      }),
    })),
  );
  const cash = await Promise.all(
    plan.cash.map(async (c) => ({
      id: c.id,
      startDate: c.startDate,
      endDate: c.endDate,
      transferId: c.transferId ?? null,
      createdAt: c.createdAt,
      enc: await sealCash(key, c.id, { title: c.title, amount: c.amount, note: c.note ?? null, ...normalizeSource(c.sourceType, c.bankName) }),
    })),
  );
  const loans = await Promise.all(
    plan.loans.map(async (l) => ({
      id: l.id,
      type: l.type,
      loanDate: l.loanDate,
      dueDate: l.dueDate ?? null,
      createdAt: l.createdAt,
      enc: await sealLoan(key, l.id, { person: l.person, amount: l.amount, repaid: l.repaid ?? 0, note: l.note ?? null }),
    })),
  );

  // First call: replace/merge with every category (formulas may reference each other).
  await api("/api/vault/import", { method: "POST", json: { mode, replaceLoans: mode === "replace" && !!file.loans, categories } });
  const rest: { expenses?: unknown[]; cash?: unknown[]; loans?: unknown[] }[] = [];
  for (let i = 0; i < expenses.length; i += PART) rest.push({ expenses: expenses.slice(i, i + PART) });
  for (let i = 0; i < cash.length; i += PART) rest.push({ cash: cash.slice(i, i + PART) });
  for (let i = 0; i < loans.length; i += PART) rest.push({ loans: loans.slice(i, i + PART) });
  for (const part of rest) await api("/api/vault/import", { method: "POST", json: { mode: "append", ...part } });

  const settings = await applySettings(file.settings);
  return { ...plan.result, ...(mode === "replace" ? { settings } : {}) };
}

/** Same as applySettings on the server: only the parts the file has. */
async function applySettings(partial: Backup["settings"]) {
  if (!partial || (!partial.currency && !partial.dateFormat && !partial.dashboard)) return false;
  const current = await api<Settings>("/api/settings");
  const dash = dashboardPrefsSchema.safeParse(partial.dashboard ?? current.dashboard);
  await api("/api/settings", {
    method: "PUT",
    json: {
      currency: partial.currency || current.currency,
      dateFormat: partial.dateFormat || current.dateFormat,
      dashboard: dash.success ? dash.data : current.dashboard,
    },
  });
  return true;
}
