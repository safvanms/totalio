import { randomBytes } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import { buildGraph, findCycleFrom, parseFormula, parseStoredFormula, referencedCategoryIds } from "@/lib/formula";
import type { FormulaToken } from "@/lib/formula/tokens";
import { dateKeyToUTC, isValidDateKey, utcToDateKey, retentionCutoffKey, latestTodayKey } from "@/lib/dates";
import { MAX_AMOUNT, roundMoney } from "@/lib/money";
import { isValidCashAmount } from "@/lib/cash";
import { ICON_NAMES } from "@/lib/constants";
import { backupSchema, dashboardPrefsSchema, type Backup } from "@/lib/validation";
import { badRequest } from "./http";
import { getSettings, saveSettings } from "./settings";
import { normalizeSource } from "@/lib/sources";

/*
 * Export / import of one user's data. Everything here is scoped to `userId`:
 * a restore only replaces that user's rows, never anyone else's.
 */

export const BACKUP_VERSION = 1;

export async function createBackup(db: PrismaClient, userId: string): Promise<Backup> {
  const [categories, expenses, settings, cash, loans] = await Promise.all([
    db.category.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
    db.expense.findMany({ where: { userId }, orderBy: [{ expenseDate: "asc" }, { createdAt: "asc" }] }),
    getSettings(userId),
    db.cashEntry.findMany({ where: { userId }, orderBy: [{ startDate: "asc" }, { createdAt: "asc" }] }),
    db.loanEntry.findMany({ where: { userId }, orderBy: [{ loanDate: "asc" }, { createdAt: "asc" }] }),
  ]);
  return {
    app: "totalio",
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    settings,
    categories: categories.map((c) => ({
      id: c.id,
      code: c.code,
      name: c.name,
      description: c.description,
      color: c.color,
      icon: c.icon,
      type: c.type === "CALCULATED" ? "CALCULATED" : "NORMAL",
      formula: parseStoredFormula(c.formula),
      createdAt: c.createdAt.toISOString(),
    })),
    expenses: expenses.map((e) => ({
      id: e.id,
      categoryId: e.categoryId,
      particular: e.particular,
      amount: e.amount,
      expenseDate: utcToDateKey(e.expenseDate),
      description: e.description,
      notes: e.notes,
      ...normalizeSource(e.sourceType, e.bankName),
      createdAt: e.createdAt.toISOString(),
    })),
    cash: cash.map((c) => ({
      title: c.title,
      amount: c.amount,
      startDate: utcToDateKey(c.startDate),
      endDate: utcToDateKey(c.endDate),
      note: c.note,
      ...normalizeSource(c.sourceType, c.bankName),
      ...(c.transferId ? { transferId: c.transferId } : {}),
      createdAt: c.createdAt.toISOString(),
    })),
    loans: loans.map((l) => ({
      type: l.type === "LENT" ? ("LENT" as const) : ("BORROWED" as const),
      person: l.person,
      amount: l.amount,
      repaid: l.repaid,
      loanDate: utcToDateKey(l.loanDate),
      dueDate: l.dueDate ? utcToDateKey(l.dueDate) : null,
      note: l.note,
      createdAt: l.createdAt.toISOString(),
    })),
  };
}

const HEX = /^#[0-9a-fA-F]{6}$/;
const fixColor = (c: string) => (HEX.test(c) ? c : "#64748b");
const fixIcon = (i: string, type: string) => (ICON_NAMES.includes(i) ? i : type === "CALCULATED" ? "calculator" : "tag");
const newId = () => `c${Date.now().toString(36)}${randomBytes(8).toString("hex")}`;

function parseBackup(input: unknown): Backup {
  const parsed = backupSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw badRequest(
      `This file is not a valid Totalio data file${issue ? ` (${issue.path.join(".")}: ${issue.message})` : ""}.`,
      parsed.error.flatten(),
    );
  }
  return parsed.data;
}

function checkExpense(e: Backup["expenses"][number]) {
  if (!e.particular.trim() || e.particular.length > 120) throw badRequest(`Expense "${e.particular.slice(0, 30)}" has an invalid particular.`);
  if (!isValidDateKey(e.expenseDate)) throw badRequest(`Expense "${e.particular}" has an invalid date.`);
  if (!(e.amount > 0) || e.amount > MAX_AMOUNT) throw badRequest(`Expense "${e.particular}" has an invalid amount.`);
}

/** Structural validation shared by replace and merge: the file must be self-consistent. */
function validateSelfContained(b: Backup) {
  const ids = new Set(b.categories.map((c) => c.id));
  const codes = new Set(b.categories.map((c) => c.code.toUpperCase()));
  const names = new Set(b.categories.map((c) => c.name.trim().toLowerCase()));
  if (ids.size !== b.categories.length || codes.size !== b.categories.length || names.size !== b.categories.length) {
    throw badRequest("The file contains duplicate categories (same ID, code or name).");
  }
  for (const c of b.categories) {
    if (!c.name.trim() || c.name.length > 60) throw badRequest(`Category "${c.name.slice(0, 30)}" has an invalid name.`);
  }
  const calcIds = new Set(b.categories.filter((c) => c.type === "CALCULATED").map((c) => c.id));
  for (const c of b.categories) {
    if (c.type === "CALCULATED" && c.formula?.length) {
      const p = parseFormula(c.formula as FormulaToken[]);
      if (!p.ok) throw badRequest(`Formula of "${c.name}" is invalid: ${p.error.message}`);
      for (const r of referencedCategoryIds(c.formula as FormulaToken[])) {
        if (!ids.has(r)) throw badRequest(`Formula of "${c.name}" references a category that isn't in the file.`);
      }
    }
  }
  const graph = buildGraph(b.categories.map((c) => ({ id: c.id, type: c.type, formula: (c.formula as FormulaToken[] | null) ?? null })));
  for (const id of calcIds) if (findCycleFrom(graph, id)) throw badRequest("The file contains circular formulas.");
  const expenseIds = new Set<string>();
  for (const e of b.expenses) {
    if (!ids.has(e.categoryId) || calcIds.has(e.categoryId)) throw badRequest(`Expense "${e.particular}" has an invalid category.`);
    checkExpense(e);
    if (e.id) {
      if (expenseIds.has(e.id)) throw badRequest(`Expense ID ${e.id} appears more than once in the file.`);
      expenseIds.add(e.id);
    }
  }
}

function checkCash(b: Backup) {
  for (const c of b.cash ?? []) {
    const name = c.title.slice(0, 30);
    if (!c.title.trim() || c.title.length > 60) throw badRequest(`Cash entry "${name}" has an invalid name.`);
    if (!isValidCashAmount(c)) throw badRequest(`Cash entry "${name}" has an invalid amount.`);
    if (!isValidDateKey(c.startDate) || !isValidDateKey(c.endDate) || c.endDate < c.startDate) {
      throw badRequest(`Cash entry "${name}" has invalid dates.`);
    }
  }
}

async function insertCash(tx: Prisma.TransactionClient, userId: string, rows: NonNullable<Backup["cash"]>) {
  if (!rows.length) return;
  await tx.cashEntry.createMany({
    data: rows.map((c) => ({
      userId,
      title: c.title.trim(),
      amount: roundMoney(c.amount),
      startDate: dateKeyToUTC(c.startDate),
      endDate: dateKeyToUTC(c.endDate),
      note: c.note ?? null,
      ...normalizeSource(c.sourceType, c.bankName),
      transferId: c.transferId ?? null,
      createdAt: c.createdAt ? new Date(c.createdAt) : undefined,
    })),
  });
}

function checkLoans(b: Backup) {
  for (const l of b.loans ?? []) {
    const name = l.person.slice(0, 30);
    if (!l.person.trim() || l.person.length > 60) throw badRequest(`Borrow/lend entry "${name}" has an invalid name.`);
    if (!(l.amount > 0) || l.amount > MAX_AMOUNT) throw badRequest(`Borrow/lend entry "${name}" has an invalid amount.`);
    if ((l.repaid ?? 0) < 0 || (l.repaid ?? 0) > l.amount) throw badRequest(`Borrow/lend entry "${name}" has an invalid amount paid back.`);
    if (!isValidDateKey(l.loanDate) || (l.dueDate && !isValidDateKey(l.dueDate))) throw badRequest(`Borrow/lend entry "${name}" has an invalid date.`);
  }
}

async function insertLoans(tx: Prisma.TransactionClient, userId: string, rows: NonNullable<Backup["loans"]>) {
  if (!rows.length) return;
  await tx.loanEntry.createMany({
    data: rows.map((l) => {
      const amount = roundMoney(l.amount);
      const repaid = roundMoney(l.repaid ?? 0);
      return {
        userId,
        type: l.type,
        person: l.person.trim(),
        amount,
        repaid,
        settled: repaid >= amount,
        loanDate: dateKeyToUTC(l.loanDate),
        dueDate: l.dueDate ? dateKeyToUTC(l.dueDate) : null,
        note: l.note ?? null,
        createdAt: l.createdAt ? new Date(l.createdAt) : undefined,
      };
    }),
  });
}

/** IDs (from a file) that already exist in the database, e.g. belonging to another account. */
async function takenIds(tx: Prisma.TransactionClient, kind: "category" | "expense", ids: string[]): Promise<Set<string>> {
  const out = new Set<string>();
  const CHUNK = 900;
  for (let i = 0; i < ids.length; i += CHUNK) {
    const slice = ids.slice(i, i + CHUNK);
    const rows =
      kind === "category"
        ? await tx.category.findMany({ where: { id: { in: slice } }, select: { id: true } })
        : await tx.expense.findMany({ where: { id: { in: slice } }, select: { id: true } });
    rows.forEach((r) => out.add(r.id));
  }
  return out;
}

async function applySettings(userId: string, partial: Backup["settings"]) {
  if (!partial || (!partial.currency && !partial.dateFormat && !partial.dashboard)) return false;
  const current = await getSettings(userId);
  const dash = dashboardPrefsSchema.safeParse(partial.dashboard ?? current.dashboard);
  await saveSettings(userId, {
    currency: partial.currency || current.currency,
    dateFormat: partial.dateFormat || current.dateFormat,
    dashboard: dash.success ? dash.data : current.dashboard,
  });
  return true;
}

async function insertExpenses(tx: Prisma.TransactionClient, userId: string, rows: Backup["expenses"]) {
  const CHUNK = 500;
  for (let i = 0; i < rows.length; i += CHUNK) {
    await tx.expense.createMany({
      data: rows.slice(i, i + CHUNK).map((e) => ({
        id: e.id || undefined,
        userId,
        categoryId: e.categoryId,
        particular: e.particular.trim(),
        amount: roundMoney(e.amount),
        expenseDate: dateKeyToUTC(e.expenseDate),
        description: e.description ?? null,
        notes: e.notes ?? null,
        ...normalizeSource(e.sourceType, e.bankName),
        createdAt: e.createdAt ? new Date(e.createdAt) : undefined,
      })),
    });
  }
}

async function deleteUserData(tx: Prisma.TransactionClient, userId: string, opts: { loans: boolean }) {
  await tx.categoryDependency.deleteMany({ where: { category: { userId } } });
  await tx.expense.deleteMany({ where: { userId } });
  await tx.category.deleteMany({ where: { userId } });
  await tx.cashEntry.deleteMany({ where: { userId } });
  if (opts.loans) await tx.loanEntry.deleteMany({ where: { userId } });
}

/**
 * Only the last 13 months up to today are kept: expenses dated before the
 * cutoff or in the future, and money additions that ended before the cutoff
 * or start in the future, are left out of any import.
 */
function keepRecent(b: Backup): { b: Backup; olderLeftOut: number } {
  const cutoff = retentionCutoffKey();
  const latest = latestTodayKey();
  const expenses = b.expenses.filter((e) => e.expenseDate >= cutoff && e.expenseDate <= latest);
  const cash = b.cash?.filter((c) => c.endDate >= cutoff && c.startDate <= latest);
  const olderLeftOut = b.expenses.length - expenses.length + ((b.cash?.length ?? 0) - (cash?.length ?? 0));
  return { b: { ...b, expenses, ...(b.cash ? { cash } : {}) }, olderLeftOut };
}

/** Replace mode: validates thoroughly, then replaces this user's data atomically (exact restore). */
export async function restoreBackup(db: PrismaClient, userId: string, input: unknown) {
  const parsed = parseBackup(input);
  validateSelfContained(parsed);
  const { b, olderLeftOut } = keepRecent(parsed);
  checkCash(b);
  checkLoans(b);

  await db.$transaction(
    async (tx) => {
      // Files without borrow/lend entries (CSV, Excel, older backups) leave the existing ones alone.
      await deleteUserData(tx, userId, { loans: !!b.loans });
      // Keep the file's IDs unless another account already uses them.
      const takenCats = await takenIds(tx, "category", b.categories.map((c) => c.id));
      const idMap = new Map(b.categories.map((c) => [c.id, takenCats.has(c.id) || c.id.startsWith("imp_") ? newId() : c.id]));
      const remap = (tokens: FormulaToken[]) =>
        tokens.map((t) => (t.kind === "category" ? { ...t, categoryId: idMap.get(t.categoryId)! } : t));

      for (const c of b.categories) {
        await tx.category.create({
          data: {
            id: idMap.get(c.id)!,
            userId,
            code: c.code.toUpperCase(),
            name: c.name.trim(),
            description: c.description ?? null,
            color: fixColor(c.color),
            icon: fixIcon(c.icon, c.type),
            type: c.type,
            formula: c.type === "CALCULATED" && c.formula?.length ? JSON.stringify(remap(c.formula as FormulaToken[])) : null,
            createdAt: c.createdAt ? new Date(c.createdAt) : undefined,
          },
        });
      }
      for (const c of b.categories) {
        if (c.type !== "CALCULATED" || !c.formula?.length) continue;
        const refs = referencedCategoryIds(remap(c.formula as FormulaToken[]));
        await tx.categoryDependency.createMany({ data: refs.map((r) => ({ categoryId: idMap.get(c.id)!, referencesId: r })) });
      }
      const takenExp = await takenIds(tx, "expense", b.expenses.flatMap((e) => (e.id ? [e.id] : [])));
      await insertExpenses(
        tx,
        userId,
        b.expenses.map((e) => ({ ...e, id: e.id && !takenExp.has(e.id) ? e.id : undefined, categoryId: idMap.get(e.categoryId)! })),
      );
      await insertCash(tx, userId, b.cash ?? []);
      await insertLoans(tx, userId, b.loans ?? []);
    },
    { timeout: 120_000 },
  );
  const settings = await applySettings(userId, b.settings);
  return { mode: "replace" as const, categories: b.categories.length, expenses: b.expenses.length, cash: b.cash?.length ?? 0, olderLeftOut, settings };
}

/**
 * Merge mode: keeps this user's existing data. Categories are matched by ID,
 * then by name (case-insensitive); unmatched ones are created (new code if the
 * file's code is taken). Expenses already present are skipped: by ID, or for
 * rows without a known ID by (category, date, amount, particular), counted as
 * a multiset so genuinely repeated entries are preserved. Importing the same
 * file twice therefore changes nothing.
 */
export async function mergeBackup(db: PrismaClient, userId: string, input: unknown) {
  const parsed = parseBackup(input);
  validateSelfContained(parsed);
  const { b, olderLeftOut } = keepRecent(parsed);
  checkCash(b);
  checkLoans(b);

  return db.$transaction(
    async (tx) => {
      const existing = await tx.category.findMany({ where: { userId }, select: { id: true, name: true, code: true, type: true } });
      const byId = new Map(existing.map((c) => [c.id, c]));
      const byName = new Map(existing.map((c) => [c.name.trim().toLowerCase(), c]));
      const usedCodes = new Set(existing.map((c) => c.code.toUpperCase()));
      let maxCode = existing.reduce((m, c) => Math.max(m, Number(/^C(\d+)$/.exec(c.code)?.[1] ?? 0)), 0);

      const idMap = new Map<string, string>();
      let matched = 0;
      const toCreate: Backup["categories"] = [];
      for (const c of b.categories) {
        const hit = byId.get(c.id) ?? byName.get(c.name.trim().toLowerCase());
        if (hit) {
          idMap.set(c.id, hit.id);
          matched++;
        } else toCreate.push(c);
      }

      // Pre-assign ids so formulas can reference categories created in the same merge.
      const taken = await takenIds(tx, "category", toCreate.map((c) => c.id));
      for (const c of toCreate) idMap.set(c.id, c.id.startsWith("imp_") || taken.has(c.id) ? newId() : c.id);
      const remap = (tokens: FormulaToken[]) =>
        tokens.map((t) => (t.kind === "category" ? { ...t, categoryId: idMap.get(t.categoryId) ?? t.categoryId } : t));

      for (const c of toCreate) {
        let code = c.code.toUpperCase();
        if (usedCodes.has(code)) code = `C${++maxCode}`;
        else maxCode = Math.max(maxCode, Number(/^C(\d+)$/.exec(code)?.[1] ?? 0));
        usedCodes.add(code);
        const formula = c.type === "CALCULATED" && c.formula?.length ? remap(c.formula as FormulaToken[]) : null;
        await tx.category.create({
          data: {
            id: idMap.get(c.id)!,
            userId,
            code,
            name: c.name.trim(),
            description: c.description ?? null,
            color: fixColor(c.color),
            icon: fixIcon(c.icon, c.type),
            type: c.type,
            formula: formula ? JSON.stringify(formula) : null,
            createdAt: c.createdAt ? new Date(c.createdAt) : undefined,
          },
        });
      }
      for (const c of toCreate) {
        if (c.type !== "CALCULATED" || !c.formula?.length) continue;
        const refs = referencedCategoryIds(remap(c.formula as FormulaToken[]));
        await tx.categoryDependency.createMany({ data: refs.map((r) => ({ categoryId: idMap.get(c.id)!, referencesId: r })) });
      }

      // Whole-graph checks after merging (this user's categories only).
      const all = await tx.category.findMany({ where: { userId }, select: { id: true, type: true, formula: true } });
      const graph = buildGraph(all.map((c) => ({ id: c.id, type: c.type === "CALCULATED" ? "CALCULATED" : "NORMAL", formula: parseStoredFormula(c.formula) })));
      for (const c of toCreate) if (findCycleFrom(graph, idMap.get(c.id)!)) throw badRequest("Merging would create circular formulas.");
      const calcIds = new Set(all.filter((c) => c.type === "CALCULATED").map((c) => c.id));

      // Expenses: skip what this user already has.
      const sig = (catId: string, date: string, amount: number, particular: string) =>
        `${catId}|${date}|${Math.round(amount * 100)}|${particular.trim().toLowerCase()}`;
      const stored = await tx.expense.findMany({ where: { userId }, select: { id: true, categoryId: true, expenseDate: true, amount: true, particular: true } });
      const storedIds = new Set(stored.map((e) => e.id));
      const counts = new Map<string, number>();
      for (const e of stored) {
        const k = sig(e.categoryId, utcToDateKey(e.expenseDate), e.amount, e.particular);
        counts.set(k, (counts.get(k) ?? 0) + 1);
      }
      const toInsert: Backup["expenses"] = [];
      let skipped = 0;
      for (const e of b.expenses) {
        const catId = idMap.get(e.categoryId)!;
        if (calcIds.has(catId)) {
          throw badRequest(`Expense "${e.particular}" belongs to a category that is calculated in your current data, so it can't hold expenses.`);
        }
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
        toInsert.push({ ...e, categoryId: catId });
      }
      const takenExp = await takenIds(tx, "expense", toInsert.flatMap((e) => (e.id ? [e.id] : [])));
      await insertExpenses(tx, userId, toInsert.map((e) => ({ ...e, id: e.id && !takenExp.has(e.id) ? e.id : undefined })));

      // Cash: skip entries this user already has (same name, amount and period).
      const cashSig = (t: string, a: number, s: string, e: string) => `${t.trim().toLowerCase()}|${Math.round(a * 100)}|${s}|${e}`;
      const haveCash = await tx.cashEntry.findMany({ where: { userId }, select: { title: true, amount: true, startDate: true, endDate: true } });
      const cashCounts = new Map<string, number>();
      for (const c of haveCash) {
        const k = cashSig(c.title, c.amount, utcToDateKey(c.startDate), utcToDateKey(c.endDate));
        cashCounts.set(k, (cashCounts.get(k) ?? 0) + 1);
      }
      const newCash = (b.cash ?? []).filter((c) => {
        const k = cashSig(c.title, c.amount, c.startDate, c.endDate);
        const n = cashCounts.get(k) ?? 0;
        if (n > 0) {
          cashCounts.set(k, n - 1);
          return false;
        }
        return true;
      });
      await insertCash(tx, userId, newCash);

      // Borrow/lend: skip entries this user already has (same type, person, amount and date).
      const loanSig = (t: string, p: string, a: number, d: string) => `${t}|${p.trim().toLowerCase()}|${Math.round(a * 100)}|${d}`;
      const haveLoans = await tx.loanEntry.findMany({ where: { userId }, select: { type: true, person: true, amount: true, loanDate: true } });
      const loanCounts = new Map<string, number>();
      for (const l of haveLoans) {
        const k = loanSig(l.type, l.person, l.amount, utcToDateKey(l.loanDate));
        loanCounts.set(k, (loanCounts.get(k) ?? 0) + 1);
      }
      const newLoans = (b.loans ?? []).filter((l) => {
        const k = loanSig(l.type, l.person, l.amount, l.loanDate);
        const n = loanCounts.get(k) ?? 0;
        if (n > 0) {
          loanCounts.set(k, n - 1);
          return false;
        }
        return true;
      });
      await insertLoans(tx, userId, newLoans);
      return {
        cash: newCash.length,
        mode: "merge" as const,
        categoriesCreated: toCreate.length,
        categoriesMatched: matched,
        expenses: toInsert.length,
        expensesSkipped: skipped,
        olderLeftOut,
      };
    },
    { timeout: 120_000 },
  );
}

/** Deletes this user's categories, expenses, cash and borrow/lend entries (settings and account are kept). */
export async function clearAll(db: PrismaClient, userId: string) {
  await db.$transaction(async (tx) => {
    await deleteUserData(tx, userId, { loans: true });
    // Category budgets already went with their categories; this also removes the overall budget.
    await tx.budget.deleteMany({ where: { userId } });
    // EMIs & bills and the Credit Book (payments and entries go with them).
    await tx.emi.deleteMany({ where: { userId } });
    await tx.party.deleteMany({ where: { userId } });
    await tx.saving.deleteMany({ where: { userId } });
    await tx.taxInvoice.deleteMany({ where: { userId } });
  });
}
