import type { Expense as DbExpense, Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "./db";
import { badRequest, notFound } from "./http";
import { dateKeyToUTC, isValidDateKey, utcToDateKey } from "@/lib/dates";
import { fromMinor, roundMoney, toMinor } from "@/lib/money";
import { dateKeySchema, expenseBatchSchema, expenseInputSchema } from "@/lib/validation";
import type { Expense, ExpensePoint, Paginated } from "@/lib/types";
import { audit, currencyOf, diff, fmtDay, fmtMoney, quote, type AuditEntry } from "./audit";
import { assertNotFuture, assertWithinRetention } from "./retention";
import { countEntries } from "./billing";
import { normalizeSource, sourceLabel } from "@/lib/sources";
import { isEncrypted, needsEncryptedWrite, rowIdSchema, sealedSchema, sealedSummary, WIPED_EXPENSE } from "./vault-mode";

/** What the audit log records about an expense (names, not ids). */
type ExpenseSnap = { category: string; particular: string; amount: number; date: string; description: string | null; notes: string | null; source: string };
/** The audit snapshot of a row whose category name is already known (no query). */
function snapOf(r: DbExpense, category: string): ExpenseSnap {
  return {
    category,
    particular: r.particular,
    amount: r.amount,
    date: utcToDateKey(r.expenseDate),
    description: r.description,
    notes: r.notes,
    source: sourceLabel(r),
  };
}
async function snapshots(userId: string, ids: string[]): Promise<Map<string, ExpenseSnap>> {
  const rows = await prisma.expense.findMany({ where: { id: { in: ids }, userId }, include: { category: { select: { name: true } } } });
  return new Map(rows.map((r) => [r.id, snapOf(r, r.category.name)]));
}
const line = (s: ExpenseSnap, cur: string) => `${quote(s.particular)} · ${fmtMoney(s.amount, cur)} · ${s.category} · ${fmtDay(s.date)}`;

const IS_POSTGRES = /^postgres(ql)?:\/\//.test(process.env.DATABASE_URL ?? "");

export function serializeExpense(e: DbExpense): Expense {
  return {
    id: e.id,
    categoryId: e.categoryId,
    particular: e.particular,
    amount: e.amount,
    expenseDate: utcToDateKey(e.expenseDate),
    description: e.description,
    notes: e.notes,
    ...normalizeSource(e.sourceType, e.bankName),
    createdAt: e.createdAt.toISOString(),
    updatedAt: e.updatedAt.toISOString(),
  };
}

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(500).default(20),
  q: z.string().trim().max(120).optional(),
  categoryIds: z
    .string()
    .optional()
    .transform((v) => (v ? v.split(",").filter(Boolean) : [])),
  from: z.string().optional().refine((v) => !v || isValidDateKey(v), "Invalid from date"),
  to: z.string().optional().refine((v) => !v || isValidDateKey(v), "Invalid to date"),
  min: z.coerce.number().min(0).optional(),
  max: z.coerce.number().min(0).optional(),
  sort: z.enum(["expenseDate", "amount", "particular", "category", "createdAt"]).default("expenseDate"),
  order: z.enum(["asc", "desc"]).default("desc"),
});

export type ExpenseListQuery = z.input<typeof listQuerySchema>;

function whereFrom(userId: string, q: z.output<typeof listQuerySchema>): Prisma.ExpenseWhereInput {
  const where: Prisma.ExpenseWhereInput = { userId };
  // SQLite LIKE is already case-insensitive; Postgres needs mode: "insensitive".
  if (q.q) where.particular = IS_POSTGRES ? ({ contains: q.q, mode: "insensitive" } as Prisma.StringFilter) : { contains: q.q };
  if (q.categoryIds.length) where.categoryId = { in: q.categoryIds };
  if (q.from || q.to) {
    where.expenseDate = {
      ...(q.from ? { gte: dateKeyToUTC(q.from) } : {}),
      ...(q.to ? { lte: dateKeyToUTC(q.to) } : {}),
    };
  }
  if (q.min !== undefined || q.max !== undefined) {
    where.amount = {
      ...(q.min !== undefined ? { gte: q.min } : {}),
      ...(q.max !== undefined ? { lte: q.max } : {}),
    };
  }
  return where;
}

export async function listExpenses(userId: string, params: Record<string, string | undefined>): Promise<Paginated<Expense>> {
  const q = listQuerySchema.parse(params);
  if (q.min !== undefined && q.max !== undefined && q.min > q.max) throw badRequest("Minimum amount is greater than maximum");
  const where = whereFrom(userId, q);
  const orderBy: Prisma.ExpenseOrderByWithRelationInput[] =
    q.sort === "category"
      ? [{ category: { name: q.order } }, { expenseDate: "desc" }]
      : [{ [q.sort]: q.order }, { createdAt: "desc" }];
  const [total, agg] = await Promise.all([
    prisma.expense.count({ where }),
    prisma.expense.aggregate({ where, _sum: { amount: true } }),
  ]);
  const pageCount = Math.max(1, Math.ceil(total / q.pageSize));
  const page = Math.min(q.page, pageCount);
  const rows = await prisma.expense.findMany({ where, orderBy, skip: (page - 1) * q.pageSize, take: q.pageSize });
  return {
    items: rows.map(serializeExpense),
    total,
    page,
    pageSize: q.pageSize,
    pageCount,
    sum: fromMinor(toMinor(agg._sum.amount ?? 0)),
  };
}

/** All matching rows (no pagination) for exports. */
export async function exportExpenses(userId: string, params: Record<string, string | undefined>): Promise<Expense[]> {
  const q = listQuerySchema.parse({ ...params, page: 1, pageSize: 1 });
  const rows = await prisma.expense.findMany({
    where: whereFrom(userId, q),
    orderBy: q.sort === "category" ? [{ category: { name: q.order } }] : [{ [q.sort]: q.order }],
  });
  return rows.map(serializeExpense);
}

/** Lean rows for analytics in a date range. */
export async function expensePoints(userId: string, from?: string | null, to?: string | null): Promise<ExpensePoint[]> {
  if (from && !isValidDateKey(from)) throw badRequest("Invalid from date");
  if (to && !isValidDateKey(to)) throw badRequest("Invalid to date");
  const rows = await prisma.expense.findMany({
    where: {
      userId,
      ...(from || to
        ? { expenseDate: { ...(from ? { gte: dateKeyToUTC(from) } : {}), ...(to ? { lte: dateKeyToUTC(to) } : {}) } }
        : {}),
    },
    select: { id: true, categoryId: true, particular: true, amount: true, expenseDate: true, sourceType: true, bankName: true },
    orderBy: { expenseDate: "asc" },
  });
  return rows.map((r) => ({ ...r, ...normalizeSource(r.sourceType, r.bankName), expenseDate: utcToDateKey(r.expenseDate) }));
}

/** The categories must exist, belong to this user, and be normal (not calculated). Returns their names by id. */
async function assertNormalCategories(userId: string, ids: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  const cats = await prisma.category.findMany({ where: { id: { in: unique }, userId }, select: { id: true, name: true, code: true, type: true } });
  if (cats.length !== unique.length) throw badRequest("The selected category does not exist.");
  const calc = cats.find((c) => c.type === "CALCULATED");
  if (calc) {
    throw badRequest(`"${calc.name || calc.code}" is a calculated category. Its total comes from its formula, so expenses can't be added to it directly.`);
  }
  return new Map(cats.map((c) => [c.id, c.name]));
}

export async function getExpense(userId: string, id: string): Promise<Expense> {
  const e = await prisma.expense.findFirst({ where: { id, userId } });
  if (!e) throw notFound("Expense");
  return serializeExpense(e);
}

/** Accepts a single expense object or `{ expenses: [...] }` for quick multi-add. */
export async function createExpenses(userId: string, body: unknown): Promise<Expense[]> {
  if (await isEncrypted(userId)) return createSealedExpenses(userId, body);
  const list =
    body && typeof body === "object" && "expenses" in body
      ? expenseBatchSchema.parse(body).expenses
      : [expenseInputSchema.parse(body)];
  const names = await assertNormalCategories(userId, list.map((e) => e.categoryId));
  for (const e of list) {
    assertWithinRetention(e.expenseDate, "The expense date");
    assertNotFuture(e.expenseDate, "The expense date");
  }
  const created = await prisma.$transaction(
    list.map((e) =>
      prisma.expense.create({
        data: {
          userId,
          categoryId: e.categoryId,
          particular: e.particular,
          amount: roundMoney(e.amount),
          expenseDate: dateKeyToUTC(e.expenseDate),
          description: e.description,
          notes: e.notes,
          ...normalizeSource(e.sourceType, e.bankName),
        },
      }),
    ),
  );
  await countEntries(userId, created.length);
  const cur = await currencyOf(userId);
  await audit(
    created.map((c): AuditEntry => {
      const s = snapOf(c, names.get(c.categoryId) ?? ""); // the rows just saved and their category names: no re-read
      return { userId, action: "expense.create", entityId: c.id, summary: `Added expense ${line(s, cur)}`, details: { after: s } };
    }),
  );
  return created.map(serializeExpense);
}

export async function updateExpense(userId: string, id: string, body: unknown): Promise<Expense> {
  if (await isEncrypted(userId)) return updateSealedExpense(userId, id, body);
  const data = expenseInputSchema.partial().parse(body);
  // The "before" snapshot is also the ownership check (404 otherwise).
  const before = (await snapshots(userId, [id])).get(id);
  if (!before) throw notFound("Expense");
  const names = data.categoryId ? await assertNormalCategories(userId, [data.categoryId]) : null;
  if (data.expenseDate) {
    assertWithinRetention(data.expenseDate, "The expense date");
    assertNotFuture(data.expenseDate, "The expense date");
  }
  const updated = await prisma.expense.update({
    where: { id },
    data: {
      categoryId: data.categoryId,
      particular: data.particular,
      amount: data.amount === undefined ? undefined : roundMoney(data.amount),
      expenseDate: data.expenseDate ? dateKeyToUTC(data.expenseDate) : undefined,
      description: data.description,
      notes: data.notes,
      // Source and bank name always change together.
      ...(data.sourceType !== undefined ? normalizeSource(data.sourceType, data.bankName) : {}),
    },
  });
  // Built from the saved row (no re-read); the category name is the new one's, or unchanged.
  const after = snapOf(updated, (names && names.get(updated.categoryId)) ?? before.category);
  const changes = diff(before, after);
  if (changes.length) {
    const cur = await currencyOf(userId);
    await audit({
      userId,
      action: "expense.update",
      entityId: id,
      summary: `Edited expense ${quote(after.particular)}: ${changes.map((c) => c.field).join(", ")} (now ${fmtMoney(after.amount, cur)} · ${fmtDay(after.date)})`,
      details: { before, after, changes },
    });
  }
  return serializeExpense(updated);
}

export async function deleteExpenses(userId: string, ids: string[]): Promise<number> {
  if (!ids.length) throw badRequest("No expenses selected");
  if (await isEncrypted(userId)) {
    const res = await prisma.expense.deleteMany({ where: { id: { in: ids }, userId } });
    if (res.count) {
      await audit({
        userId,
        action: "expense.delete",
        entityId: ids.length === 1 ? ids[0] : null,
        summary: sealedSummary("expense.delete", `${res.count} entr${res.count === 1 ? "y" : "ies"}`),
        details: { ids },
      });
    }
    return res.count;
  }
  const [snaps, cur] = await Promise.all([snapshots(userId, ids), currencyOf(userId)]);
  const res = await prisma.expense.deleteMany({ where: { id: { in: ids }, userId } });
  const gone = [...snaps];
  if (gone.length === 1) {
    const [id, s] = gone[0];
    await audit({ userId, action: "expense.delete", entityId: id, summary: `Deleted expense ${line(s, cur)}`, details: { before: s } });
  } else if (gone.length > 1) {
    const total = gone.reduce((t, [, s]) => t + s.amount, 0);
    await audit({
      userId,
      action: "expense.delete",
      summary: `Deleted ${gone.length} expenses (total ${fmtMoney(total, cur)})`,
      details: { items: gone.map(([id, s]) => ({ id, ...s })) },
    });
  }
  return res.count;
}

/* End-to-end encrypted accounts (Totalio Business) ---------------------------------
 * The browser sends the row id it chose, the ledger, the date and the sealed
 * details. The server checks what it can (ownership, ledger type, dates) and
 * never sees the particular, amount, notes or money source. */

const sealedExpenseSchema = z.object({ id: rowIdSchema, categoryId: z.string().min(1, "Choose a category"), expenseDate: dateKeySchema, enc: sealedSchema });
const sealedUpdateSchema = z.object({ categoryId: z.string().min(1).optional(), expenseDate: dateKeySchema.optional(), enc: sealedSchema });
const hasEnc = (v: unknown) => !!v && typeof v === "object" && "enc" in v;

async function createSealedExpenses(userId: string, body: unknown): Promise<Expense[]> {
  const batch = body && typeof body === "object" && "expenses" in body;
  const raw = batch ? (body as { expenses: unknown }).expenses : [body];
  if (!Array.isArray(raw) || !raw.every(hasEnc)) throw needsEncryptedWrite();
  const list = z.array(sealedExpenseSchema).min(1).max(500).parse(raw);
  await assertNormalCategories(userId, list.map((e) => e.categoryId));
  for (const e of list) {
    assertWithinRetention(e.expenseDate, "The expense date");
    assertNotFuture(e.expenseDate, "The expense date");
  }
  const created = await prisma.$transaction(
    list.map((e) =>
      prisma.expense.create({ data: { id: e.id, userId, categoryId: e.categoryId, expenseDate: dateKeyToUTC(e.expenseDate), enc: e.enc, ...WIPED_EXPENSE } }),
    ),
  );
  await countEntries(userId, created.length);
  await audit(
    created.map((c): AuditEntry => ({
      userId,
      action: "expense.create",
      entityId: c.id,
      summary: sealedSummary("expense.create", fmtDay(utcToDateKey(c.expenseDate))),
    })),
  );
  return created.map(serializeExpense);
}

async function updateSealedExpense(userId: string, id: string, body: unknown): Promise<Expense> {
  if (!hasEnc(body)) throw needsEncryptedWrite();
  const data = sealedUpdateSchema.parse(body);
  await getExpense(userId, id); // ownership check (404 otherwise)
  if (data.categoryId) await assertNormalCategories(userId, [data.categoryId]);
  if (data.expenseDate) {
    assertWithinRetention(data.expenseDate, "The expense date");
    assertNotFuture(data.expenseDate, "The expense date");
  }
  const updated = await prisma.expense.update({
    where: { id },
    data: { categoryId: data.categoryId, expenseDate: data.expenseDate ? dateKeyToUTC(data.expenseDate) : undefined, enc: data.enc, ...WIPED_EXPENSE },
  });
  await audit({ userId, action: "expense.update", entityId: id, summary: sealedSummary("expense.update", fmtDay(utcToDateKey(updated.expenseDate))) });
  return serializeExpense(updated);
}
