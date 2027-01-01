import "server-only";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { prisma } from "./db";
import { badRequest, conflict, HttpError } from "./http";
import { planRowOf, sha256, type SessionUser } from "./auth";
import { audit } from "./audit";
import { countEntries, tierAt } from "./billing";
import { clearAll } from "./backup";
import { serializeCategory } from "./categories";
import { serializeExpense } from "./expenses";
import { toDto as cashDto } from "./cash";
import { toLoanDto } from "./loans";
import { toBudgetDto } from "./budgets";
import { toEmiDto } from "./emis";
import { toEntryDto, toPartyDto } from "./parties";
import { toSavingDto } from "./savings";
import { sealedInvoiceSchema, toInvoiceDto, WIPED_INVOICE } from "./tax-invoices";
import { taxInvoiceSecretSchema } from "@/lib/tax-invoice";
import {
  rowIdSchema,
  sealedSchema,
  sealedSummary,
  SEALED_AUDIT_AREAS,
  WIPED_CASH,
  WIPED_CATEGORY,
  WIPED_EXPENSE,
  WIPED_LOAN,
  WIPED_BUDGET,
  WIPED_EMI,
  WIPED_PARTY,
  WIPED_PARTY_ENTRY,
  WIPED_SAVING,
} from "./vault-mode";
import { buildGraph, findCycleFrom, parseFormula, parseStoredFormula, referencedCategoryIds } from "@/lib/formula";
import { formulaSchema, type FormulaToken } from "@/lib/formula/tokens";
import { dateKeySchema, hexColor } from "@/lib/validation";
import { roundMoney, toMinor } from "@/lib/money";
import { dateKeyToUTC, latestTodayKey, retentionCutoffKey } from "@/lib/dates";
import { ICON_NAMES } from "@/lib/constants";

/*
 * End-to-end encryption for Totalio Business (server side).
 *
 * The server only ever stores and returns sealed values: the data key is
 * created in the owner's browser and kept there, and the copies stored here
 * are locked with the owner's passphrase / recovery key. Nothing in this file
 * can read an encrypted name or amount, and nothing tries to.
 */

export type VaultState = "off" | "setup" | "encrypted";

export interface VaultStatus {
  /** off = plain account; setup = Business without encryption yet; encrypted = vault exists */
  /** Whose status this is: the app checks it, so one account's status is never applied to another signed in on the same phone */
  userId: string;
  state: VaultState;
  meta: {
    id: string;
    kdfSalt: string;
    kdfIterations: number;
    passWrapped: string;
    recoverySalt: string;
    recoveryWrapped: string;
    createdAt: string;
  } | null;
  /** Rows still in plain text (the first encryption hasn't finished) */
  pending: number;
  /** The account moved to the General plan: the owner's browser turns the data back into plain text, then the vault goes. */
  downgrade: boolean;
}

async function plainRows(userId: string) {
  const counts = await Promise.all([
    prisma.category.count({ where: { userId, enc: null } }),
    prisma.expense.count({ where: { userId, enc: null } }),
    prisma.cashEntry.count({ where: { userId, enc: null } }),
    prisma.loanEntry.count({ where: { userId, enc: null } }),
    prisma.budget.count({ where: { userId, enc: null } }),
    prisma.emi.count({ where: { userId, enc: null } }),
    prisma.party.count({ where: { userId, enc: null } }),
    prisma.partyEntry.count({ where: { userId, enc: null } }),
    prisma.saving.count({ where: { userId, enc: null } }),
    prisma.taxInvoice.count({ where: { userId, enc: null } }),
  ]);
  return counts.reduce((a, b) => a + b, 0);
}

/**
 * The plan running now. Every payment and admin grant moves paidUntil to the plan's end, so when
 * the signed-in user's paidUntil (read with the session, no query) is empty or past, no plan runs
 * and the payments needn't be read: one query less on every page load for most people.
 */
async function runningTier(user: Pick<SessionUser, "id">) {
  const row = planRowOf(user);
  if (row && (!row.paidUntil || row.paidUntil.getTime() <= Date.now())) return null;
  return tierAt(user.id);
}

export async function vaultStatus(user: Pick<SessionUser, "id" | "isDemo">): Promise<VaultStatus> {
  const vault = await prisma.vault.findUnique({ where: { userId: user.id } });
  if (vault) {
    return {
      userId: user.id,
      state: "encrypted",
      meta: {
        id: vault.id,
        kdfSalt: vault.kdfSalt,
        kdfIterations: vault.kdfIterations,
        passWrapped: vault.passWrapped,
        recoverySalt: vault.recoverySalt,
        recoveryWrapped: vault.recoveryWrapped,
        createdAt: vault.createdAt.toISOString(),
      },
      pending: vault.migratedAt ? 0 : await plainRows(user.id),
      // Only an active General plan: an expired plan keeps its encryption until renewed.
      downgrade: (await runningTier(user)) === "general",
    };
  }
  const business = !user.isDemo && (await runningTier(user)) === "business";
  return { userId: user.id, state: business ? "setup" : "off", meta: null, pending: 0, downgrade: false };
}

const ownerOnly = (user: SessionUser) => {
  if (user.viaAdmin) throw new HttpError(403, "Only the account owner can manage encryption.");
};

const b64 = z.string().min(8).max(400).regex(/^[A-Za-z0-9+/=.]+$/);
const createSchema = z.object({
  kdfSalt: b64,
  kdfIterations: z.number().int().min(100_000).max(10_000_000),
  passWrapped: b64,
  recoverySalt: b64,
  recoveryWrapped: b64,
  authToken: b64,
});

/**
 * Old audit lines of this account held names and amounts in readable form.
 * Once the account is encrypted they're reduced to what happened and when.
 */
async function scrubAuditLog(userId: string) {
  const actions = await prisma.auditLog.findMany({
    where: { userId, area: { in: SEALED_AUDIT_AREAS } },
    select: { action: true },
    distinct: ["action"],
  });
  await prisma.$transaction([
    ...actions.map(({ action }) =>
      prisma.auditLog.updateMany({ where: { userId, action }, data: { summary: sealedSummary(action), details: null } }),
    ),
    // Exports recorded the search text used.
    prisma.auditLog.updateMany({ where: { userId, area: "data" }, data: { details: null } }),
  ]);
}

export async function createVault(user: SessionUser, input: unknown) {
  ownerOnly(user);
  const v = createSchema.parse(input);
  if (await prisma.vault.findUnique({ where: { userId: user.id }, select: { id: true } })) throw conflict("Encryption is already set up for this account.");
  if ((await tierAt(user.id)) !== "business") throw new HttpError(403, "End-to-end encryption is part of Totalio Business.");
  const { authToken, ...keys } = v;
  // Nothing to encrypt yet (new account): mark it done straight away.
  const empty = (await plainRows(user.id)) === 0;
  await prisma.vault.create({ data: { userId: user.id, ...keys, authHash: sha256(authToken), migratedAt: empty ? new Date() : null } });
  await scrubAuditLog(user.id);
  await audit({ userId: user.id, action: "vault.create", summary: "Turned on end-to-end encryption" });
  return vaultStatus(user);
}

const rewrapSchema = z
  .object({
    authToken: b64,
    kdfSalt: b64.optional(),
    kdfIterations: z.number().int().min(100_000).max(10_000_000).optional(),
    passWrapped: b64.optional(),
    recoverySalt: b64.optional(),
    recoveryWrapped: b64.optional(),
  })
  .refine((v) => (v.passWrapped ? v.kdfSalt && v.kdfIterations : true) && (v.recoveryWrapped ? v.recoverySalt : true), "Incomplete key data")
  .refine((v) => v.passWrapped || v.recoveryWrapped, "Nothing to change");

/** New passphrase and/or new recovery key for the same data key. The browser proves it holds the key. */
export async function rewrapVault(user: SessionUser, input: unknown) {
  ownerOnly(user);
  const v = rewrapSchema.parse(input);
  const vault = await prisma.vault.findUnique({ where: { userId: user.id } });
  if (!vault) throw badRequest("Encryption isn't set up for this account.");
  const a = Buffer.from(sha256(v.authToken));
  const b = Buffer.from(vault.authHash);
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new HttpError(403, "This device couldn't prove it holds the encryption key. Unlock again and retry.");
  await prisma.vault.update({
    where: { userId: user.id },
    data: {
      ...(v.passWrapped ? { kdfSalt: v.kdfSalt, kdfIterations: v.kdfIterations, passWrapped: v.passWrapped } : {}),
      ...(v.recoveryWrapped ? { recoverySalt: v.recoverySalt, recoveryWrapped: v.recoveryWrapped } : {}),
    },
  });
  await audit({
    userId: user.id,
    action: v.passWrapped ? "vault.passphrase" : "vault.recovery",
    summary: [v.passWrapped && "Changed the encryption passphrase", v.recoveryWrapped && "Made a new recovery key"].filter(Boolean).join(" and "),
  });
  return vaultStatus(user);
}

/**
 * Lost both the passphrase and the recovery key: nobody can read the data any
 * more, so the only way forward is to delete it and set encryption up again.
 */
export async function resetVault(user: SessionUser, input: unknown) {
  ownerOnly(user);
  z.object({ confirm: z.literal("DELETE") }).parse(input);
  await clearAll(prisma, user.id);
  await prisma.vault.deleteMany({ where: { userId: user.id } });
  await audit({ userId: user.id, action: "vault.reset", summary: "Reset encryption after losing the keys (all data deleted)" });
  return vaultStatus(user);
}

/** Every row of the account, sealed values as they are. The browser decrypts and does the maths. */
export async function vaultData(userId: string) {
  const [categories, expenses, cash, loans, budgets, emis, parties, savings, invoices] = await Promise.all([
    prisma.category.findMany({ where: { userId }, include: { dependents: { select: { categoryId: true } } }, orderBy: { createdAt: "asc" } }),
    prisma.expense.findMany({ where: { userId }, orderBy: [{ expenseDate: "asc" }, { createdAt: "asc" }] }),
    prisma.cashEntry.findMany({ where: { userId }, orderBy: [{ startDate: "desc" }, { createdAt: "desc" }] }),
    prisma.loanEntry.findMany({ where: { userId }, orderBy: [{ loanDate: "desc" }, { createdAt: "desc" }] }),
    prisma.budget.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
    prisma.emi.findMany({ where: { userId }, include: { payments: true }, orderBy: { createdAt: "asc" } }),
    prisma.party.findMany({ where: { userId }, include: { entries: true }, orderBy: { createdAt: "asc" } }),
    prisma.saving.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
    prisma.taxInvoice.findMany({ where: { userId }, orderBy: { createdAt: "desc" } }),
  ]);
  return {
    categories: categories.map((c) => ({ ...serializeCategory(c), enc: c.enc })),
    expenses: expenses.map((e) => ({ ...serializeExpense(e), enc: e.enc })),
    cash: cash.map((c) => ({ ...cashDto(c), enc: c.enc })),
    loans: loans.map((l) => ({ ...toLoanDto(l), enc: l.enc })),
    budgets: budgets.map((b) => ({ ...toBudgetDto(b), enc: b.enc })),
    emis: emis.map((e) => ({ ...toEmiDto(e), enc: e.enc })),
    parties: parties.map((p) => ({ ...toPartyDto(p), enc: p.enc, entries: p.entries.map((e) => ({ ...toEntryDto(e), enc: e.enc })) })),
    savings: savings.map((s) => ({ ...toSavingDto(s), enc: s.enc })),
    invoices: invoices.map((i) => ({ ...toInvoiceDto(i), enc: i.enc })),
  };
}

/* First encryption ----------------------------------------------------- */

const migrateItem = z.object({ id: z.string().min(1).max(64), enc: sealedSchema, updatedAt: z.string().datetime() });
const migrateSchema = z
  .object({
    categories: z.array(migrateItem).max(1000).default([]),
    expenses: z.array(migrateItem).max(1000).default([]),
    cash: z.array(migrateItem).max(1000).default([]),
    loans: z.array(migrateItem).max(1000).default([]),
    budgets: z.array(migrateItem).max(1000).default([]),
    emis: z.array(migrateItem).max(1000).default([]),
    parties: z.array(migrateItem).max(1000).default([]),
    partyEntries: z.array(migrateItem).max(1000).default([]),
    savings: z.array(migrateItem).max(1000).default([]),
    invoices: z.array(migrateItem.extend({ enc: sealedInvoiceSchema })).max(1000).default([]),
  })
  .refine(
    (v) => v.categories.length + v.expenses.length + v.cash.length + v.loans.length + v.budgets.length + v.emis.length + v.parties.length + v.partyEntries.length + v.savings.length + v.invoices.length <= 1000,
    "Send at most 1000 rows at a time",
  );

/**
 * Replaces plain rows with the sealed versions the browser made. A row is only
 * changed if it is still plain and unchanged since the browser read it
 * (updatedAt), so an edit made meanwhile is never overwritten: that row is
 * simply sent again in the next round.
 */
export async function migrateRows(user: SessionUser, input: unknown) {
  ownerOnly(user);
  const v = migrateSchema.parse(input);
  const vault = await prisma.vault.findUnique({ where: { userId: user.id }, select: { id: true } });
  if (!vault) throw badRequest("Set up encryption first.");
  const userId = user.id;
  const at = (s: string) => new Date(s);
  const results = await prisma.$transaction(
    [
      ...v.categories.map((r) =>
        prisma.category.updateMany({ where: { id: r.id, userId, enc: null, updatedAt: at(r.updatedAt) }, data: { enc: r.enc, ...WIPED_CATEGORY } }),
      ),
      ...v.expenses.map((r) =>
        prisma.expense.updateMany({ where: { id: r.id, userId, enc: null, updatedAt: at(r.updatedAt) }, data: { enc: r.enc, ...WIPED_EXPENSE } }),
      ),
      ...v.cash.map((r) =>
        prisma.cashEntry.updateMany({ where: { id: r.id, userId, enc: null, updatedAt: at(r.updatedAt) }, data: { enc: r.enc, ...WIPED_CASH } }),
      ),
      ...v.loans.map((r) =>
        prisma.loanEntry.updateMany({ where: { id: r.id, userId, enc: null, updatedAt: at(r.updatedAt) }, data: { enc: r.enc, ...WIPED_LOAN } }),
      ),
      ...v.budgets.map((r) =>
        prisma.budget.updateMany({ where: { id: r.id, userId, enc: null, updatedAt: at(r.updatedAt) }, data: { enc: r.enc, ...WIPED_BUDGET } }),
      ),
      ...v.emis.map((r) => prisma.emi.updateMany({ where: { id: r.id, userId, enc: null, updatedAt: at(r.updatedAt) }, data: { enc: r.enc, ...WIPED_EMI } })),
      ...v.parties.map((r) => prisma.party.updateMany({ where: { id: r.id, userId, enc: null, updatedAt: at(r.updatedAt) }, data: { enc: r.enc, ...WIPED_PARTY } })),
      ...v.partyEntries.map((r) =>
        prisma.partyEntry.updateMany({ where: { id: r.id, userId, enc: null, updatedAt: at(r.updatedAt) }, data: { enc: r.enc, ...WIPED_PARTY_ENTRY } }),
      ),
      ...v.savings.map((r) => prisma.saving.updateMany({ where: { id: r.id, userId, enc: null, updatedAt: at(r.updatedAt) }, data: { enc: r.enc, ...WIPED_SAVING } })),
      ...v.invoices.map((r) => prisma.taxInvoice.updateMany({ where: { id: r.id, userId, enc: null, updatedAt: at(r.updatedAt) }, data: { enc: r.enc, ...WIPED_INVOICE } })),
    ],
  );
  const encrypted = results.reduce((n, r) => n + r.count, 0);
  const remaining = await plainRows(userId);
  if (!remaining) {
    const done = await prisma.vault.updateMany({ where: { userId, migratedAt: null }, data: { migratedAt: new Date() } });
    if (done.count) await audit({ userId, action: "vault.migrated", summary: "Finished encrypting all existing data" });
  }
  return { encrypted, remaining };
}

/* Back to plain text (moved to the General plan) -------------------------
 * The owner's browser decrypts each row and sends the readable values. A row
 * is only changed if it still holds exactly the sealed value the browser
 * decrypted, so an edit made meanwhile is never overwritten. When no sealed
 * row is left the vault is removed and the account is an ordinary one again. */

async function sealedRows(userId: string) {
  const counts = await Promise.all([
    prisma.category.count({ where: { userId, enc: { not: null } } }),
    prisma.expense.count({ where: { userId, enc: { not: null } } }),
    prisma.cashEntry.count({ where: { userId, enc: { not: null } } }),
    prisma.loanEntry.count({ where: { userId, enc: { not: null } } }),
    prisma.budget.count({ where: { userId, enc: { not: null } } }),
    prisma.emi.count({ where: { userId, enc: { not: null } } }),
    prisma.party.count({ where: { userId, enc: { not: null } } }),
    prisma.partyEntry.count({ where: { userId, enc: { not: null } } }),
    prisma.saving.count({ where: { userId, enc: { not: null } } }),
    prisma.taxInvoice.count({ where: { userId, enc: { not: null } } }),
  ]);
  return counts.reduce((a, b) => a + b, 0);
}

const text = (max: number) => z.string().max(max);
const optText = (max: number) => z.string().max(max).nullable();
const money = z.number().finite().min(0).max(1e12);
const source = { sourceType: z.enum(["CASH", "BANK"]), bankName: optText(200) };
const was = { id: z.string().min(1).max(64), enc: sealedSchema };
const decryptSchema = z
  .object({
    categories: z.array(z.object({ ...was, name: text(200), description: optText(2000) })).max(1000).default([]),
    expenses: z
      .array(z.object({ ...was, particular: text(500), amount: money, description: optText(5000), notes: optText(5000), ...source }))
      .max(1000)
      .default([]),
    // The half of a transfer the money leaves is negative.
    cash: z.array(z.object({ ...was, title: text(500), amount: z.number().finite().min(-1e12).max(1e12), note: optText(5000), ...source })).max(1000).default([]),
    loans: z.array(z.object({ ...was, person: text(500), amount: money, repaid: money, note: optText(5000) })).max(1000).default([]),
    budgets: z.array(z.object({ ...was, amount: money, note: optText(5000) })).max(1000).default([]),
    emis: z.array(z.object({ ...was, name: text(500), amount: money, note: optText(5000), ...source })).max(1000).default([]),
    parties: z.array(z.object({ ...was, name: text(500), phone: optText(100), note: optText(5000) })).max(1000).default([]),
    partyEntries: z.array(z.object({ ...was, amount: money, note: optText(5000) })).max(1000).default([]),
    savings: z.array(z.object({ ...was, name: text(500), target: money.nullable(), monthly: money.nullable(), note: optText(5000) })).max(1000).default([]),
    invoices: z.array(z.object({ id: was.id, enc: sealedInvoiceSchema, data: taxInvoiceSecretSchema })).max(1000).default([]),
  })
  .refine(
    (v) => v.categories.length + v.expenses.length + v.cash.length + v.loans.length + v.budgets.length + v.emis.length + v.parties.length + v.partyEntries.length + v.savings.length + v.invoices.length <= 1000,
    "Send at most 1000 rows at a time",
  );

export async function decryptRows(user: SessionUser, input: unknown) {
  ownerOnly(user);
  const v = decryptSchema.parse(input);
  const userId = user.id;
  if (!(await prisma.vault.findUnique({ where: { userId }, select: { id: true } }))) return { decrypted: 0, remaining: 0, done: true };
  if ((await tierAt(userId)) !== "general") throw new HttpError(409, "Encryption stays on while the account is on Totalio Business.");
  const results = await prisma.$transaction([
    ...v.categories.map(({ id, enc, ...d }) => prisma.category.updateMany({ where: { id, userId, enc }, data: { ...d, enc: null } })),
    ...v.expenses.map(({ id, enc, ...d }) =>
      prisma.expense.updateMany({ where: { id, userId, enc }, data: { ...d, amount: roundMoney(d.amount), enc: null } }),
    ),
    ...v.cash.map(({ id, enc, ...d }) => prisma.cashEntry.updateMany({ where: { id, userId, enc }, data: { ...d, amount: roundMoney(d.amount), enc: null } })),
    ...v.loans.map(({ id, enc, ...d }) => {
      const amount = roundMoney(d.amount);
      const repaid = roundMoney(d.repaid);
      return prisma.loanEntry.updateMany({ where: { id, userId, enc }, data: { ...d, amount, repaid, settled: toMinor(repaid) >= toMinor(amount), enc: null } });
    }),
    ...v.budgets.map(({ id, enc, ...d }) => prisma.budget.updateMany({ where: { id, userId, enc }, data: { ...d, amount: roundMoney(d.amount), enc: null } })),
    ...v.emis.map(({ id, enc, ...d }) => prisma.emi.updateMany({ where: { id, userId, enc }, data: { ...d, amount: roundMoney(d.amount), enc: null } })),
    ...v.parties.map(({ id, enc, ...d }) => prisma.party.updateMany({ where: { id, userId, enc }, data: { ...d, enc: null } })),
    ...v.partyEntries.map(({ id, enc, ...d }) => prisma.partyEntry.updateMany({ where: { id, userId, enc }, data: { ...d, amount: roundMoney(d.amount), enc: null } })),
    ...v.savings.map(({ id, enc, ...d }) =>
      prisma.saving.updateMany({ where: { id, userId, enc }, data: { ...d, target: d.target === null ? null : roundMoney(d.target), monthly: d.monthly === null ? null : roundMoney(d.monthly), enc: null } }),
    ),
    ...v.invoices.map(({ id, enc, data }) => prisma.taxInvoice.updateMany({ where: { id, userId, enc }, data: { data: JSON.stringify(data), enc: null } })),
  ]);
  const decrypted = results.reduce((n, r) => n + r.count, 0);
  const remaining = await sealedRows(userId);
  if (!remaining) {
    const gone = await prisma.vault.deleteMany({ where: { userId } });
    if (gone.count) await audit({ userId, action: "vault.off", summary: "Turned off end-to-end encryption after moving to the General plan (data kept)" });
  }
  return { decrypted, remaining, done: !remaining };
}

/* Import into an encrypted account --------------------------------------
 * The browser reads the file, matches it against the decrypted data (merge),
 * seals every row and sends it here in parts. The server checks structure:
 * ownership, ledger types, formulas, dates. */

const icon = z.string().refine((v) => ICON_NAMES.includes(v), "Invalid icon");
const createdAt = z.string().datetime().optional();
const importSchema = z.object({
  mode: z.enum(["replace", "merge", "append"]),
  /** replace: also delete existing borrow/lend entries (only when the file has its own) */
  replaceLoans: z.boolean().default(false),
  categories: z
    .array(
      z.object({
        id: rowIdSchema,
        code: z.string().regex(/^C\d{1,6}$/, "Invalid code"),
        enc: sealedSchema,
        color: hexColor,
        icon,
        type: z.enum(["NORMAL", "CALCULATED"]),
        formula: formulaSchema.nullable().optional(),
        createdAt,
      }),
    )
    .max(5000)
    .default([]),
  expenses: z.array(z.object({ id: rowIdSchema, categoryId: z.string().min(1), expenseDate: dateKeySchema, enc: sealedSchema, createdAt })).max(2000).default([]),
  cash: z
    .array(z.object({ id: rowIdSchema, startDate: dateKeySchema, endDate: dateKeySchema, enc: sealedSchema, transferId: z.string().max(64).nullable().optional(), createdAt }))
    .max(2000)
    .default([]),
  loans: z
    .array(
      z.object({
        id: rowIdSchema,
        type: z.enum(["BORROWED", "LENT"]),
        loanDate: dateKeySchema,
        dueDate: dateKeySchema.nullable().optional(),
        enc: sealedSchema,
        createdAt,
      }),
    )
    .max(2000)
    .default([]),
});

export async function importSealed(user: SessionUser, input: unknown) {
  const v = importSchema.parse(input);
  const userId = user.id;
  if (!(await prisma.vault.findUnique({ where: { userId }, select: { id: true } }))) throw badRequest("This account isn't encrypted.");
  const cutoff = retentionCutoffKey();
  const latest = latestTodayKey();
  for (const e of v.expenses) if (e.expenseDate < cutoff || e.expenseDate > latest) throw badRequest("An entry is dated outside the 13 months Totalio keeps.");
  for (const c of v.cash) if (c.endDate < c.startDate || c.endDate < cutoff || c.startDate > latest) throw badRequest("A money entry has invalid dates.");
  for (const c of v.categories) {
    if (c.type === "CALCULATED" && c.formula?.length) {
      const p = parseFormula(c.formula as FormulaToken[], () => c.code);
      if (!p.ok) throw badRequest(`A formula in the file is invalid: ${p.error.message}`);
    }
  }
  const when = (s?: string) => (s ? new Date(s) : undefined);

  await prisma.$transaction(
    async (tx) => {
      if (v.mode === "replace") {
        await tx.categoryDependency.deleteMany({ where: { category: { userId } } });
        await tx.expense.deleteMany({ where: { userId } });
        await tx.category.deleteMany({ where: { userId } });
        await tx.cashEntry.deleteMany({ where: { userId } });
        if (v.replaceLoans) await tx.loanEntry.deleteMany({ where: { userId } });
      }
      const codes = new Set((await tx.category.findMany({ where: { userId }, select: { code: true } })).map((c) => c.code));
      for (const c of v.categories) {
        if (codes.has(c.code)) throw conflict(`Code ${c.code} is already used in this account.`);
        codes.add(c.code);
        await tx.category.create({
          data: {
            id: c.id,
            userId,
            code: c.code,
            color: c.color,
            icon: c.icon,
            type: c.type,
            formula: c.type === "CALCULATED" && c.formula?.length ? JSON.stringify(c.formula) : null,
            enc: c.enc,
            ...WIPED_CATEGORY,
            createdAt: when(c.createdAt),
          },
        });
      }
      // Formulas may only use this account's categories, and must not go round in circles.
      const all = await tx.category.findMany({ where: { userId }, select: { id: true, type: true, formula: true } });
      const ids = new Set(all.map((c) => c.id));
      for (const c of v.categories) {
        if (c.type !== "CALCULATED" || !c.formula?.length) continue;
        const refs = [...new Set(referencedCategoryIds(c.formula as FormulaToken[]))];
        if (refs.some((r) => !ids.has(r) || r === c.id)) throw badRequest(`The formula of ${c.code} uses a category that doesn't exist.`);
        await tx.categoryDependency.createMany({ data: refs.map((r) => ({ categoryId: c.id, referencesId: r })) });
      }
      const graph = buildGraph(all.map((c) => ({ id: c.id, type: c.type === "CALCULATED" ? "CALCULATED" : "NORMAL", formula: parseStoredFormula(c.formula) })));
      for (const c of v.categories) if (findCycleFrom(graph, c.id)) throw badRequest("The file would create circular formulas.");

      const normal = new Set(all.filter((c) => c.type !== "CALCULATED").map((c) => c.id));
      for (const e of v.expenses) if (!normal.has(e.categoryId)) throw badRequest("An entry belongs to a category that can't hold entries.");
      if (v.expenses.length) {
        await tx.expense.createMany({
          data: v.expenses.map((e) => ({
            id: e.id,
            userId,
            categoryId: e.categoryId,
            expenseDate: dateKeyToUTC(e.expenseDate),
            enc: e.enc,
            ...WIPED_EXPENSE,
            createdAt: when(e.createdAt),
          })),
        });
      }
      if (v.cash.length) {
        await tx.cashEntry.createMany({
          data: v.cash.map((c) => ({
            id: c.id,
            userId,
            startDate: dateKeyToUTC(c.startDate),
            endDate: dateKeyToUTC(c.endDate),
            enc: c.enc,
            transferId: c.transferId ?? null,
            ...WIPED_CASH,
            createdAt: when(c.createdAt),
          })),
        });
      }
      if (v.loans.length) {
        await tx.loanEntry.createMany({
          data: v.loans.map((l) => ({
            id: l.id,
            userId,
            type: l.type,
            loanDate: dateKeyToUTC(l.loanDate),
            dueDate: l.dueDate ? dateKeyToUTC(l.dueDate) : null,
            enc: l.enc,
            ...WIPED_LOAN,
            createdAt: when(l.createdAt),
          })),
        });
      }
    },
    { timeout: 120_000 },
  );
  await countEntries(userId, v.expenses.length);
  if (v.mode !== "append") {
    await audit({
      userId,
      action: v.mode === "replace" ? "data.restore" : "data.merge",
      summary: sealedSummary(v.mode === "replace" ? "data.restore" : "data.merge"),
    });
  }
  return { ok: true };
}

/** Refuses server-side features that would need to read an encrypted account's data. */
export async function assertPlainAccount(userId: string, what: string) {
  if (await prisma.vault.findUnique({ where: { userId }, select: { id: true } })) {
    throw new HttpError(409, `${what} isn't available on the server for end-to-end encrypted accounts.`, { vault: "encrypted" });
  }
}
