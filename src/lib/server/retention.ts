import "server-only";
import { prisma } from "./db";
import { HttpError } from "./http";
import { audit, fmtDay, type AuditEntry } from "./audit";
import { dateKeyToUTC, formatDateKey, latestTodayKey, RETENTION_MONTHS, retentionCutoffKey } from "@/lib/dates";

/*
 * Data retention: Totalio keeps this month and the 12 before it (13 months).
 * Expenses dated earlier, "Add money" periods that ended earlier, and audit
 * log rows written earlier are deleted for good.
 *
 * Runs once a day from the daily cron (api/cron/reminders). maybePurgeOldData() is
 * the throttled form, for callers that may run often.
 */
const EVERY_MS = 6 * 3_600_000;
let lastRun = 0;
let lastCutoff = "";
let running: Promise<void> | null = null;

export function maybePurgeOldData(): Promise<void> {
  if (running) return running;
  const cutoff = retentionCutoffKey();
  if (Date.now() - lastRun < EVERY_MS && cutoff === lastCutoff) return Promise.resolve();
  lastRun = Date.now();
  lastCutoff = cutoff;
  const job: Promise<void> = purgeOldData()
    .then(() => undefined)
    .catch((e) => console.error("[retention] purge failed:", (e as Error).message))
    .finally(() => (running = null));
  running = job;
  return job;
}

export async function purgeOldData(now = new Date()): Promise<{ expenses: number; cash: number; logs: number }> {
  const cutoffKey = retentionCutoffKey(now);
  const cutoff = dateKeyToUTC(cutoffKey);
  const oldExpenses = { expenseDate: { lt: cutoff } };
  const oldCash = { endDate: { lt: cutoff } };

  // Count per account first, so each account's log says what was removed.
  const [byUserExp, byUserCash] = await Promise.all([
    prisma.expense.groupBy({ by: ["userId"], where: oldExpenses, _count: { _all: true } }),
    prisma.cashEntry.groupBy({ by: ["userId"], where: oldCash, _count: { _all: true } }),
  ]);
  if (!byUserExp.length && !byUserCash.length) {
    const logs = await prisma.auditLog.deleteMany({ where: { createdAt: { lt: cutoff } } });
    return { expenses: 0, cash: 0, logs: logs.count };
  }

  const [expenses, cash, logs] = await prisma.$transaction([
    prisma.expense.deleteMany({ where: oldExpenses }),
    prisma.cashEntry.deleteMany({ where: oldCash }),
    prisma.auditLog.deleteMany({ where: { createdAt: { lt: cutoff } } }),
  ]);

  const counts = new Map<string, { e: number; c: number }>();
  for (const r of byUserExp) if (r.userId) counts.set(r.userId, { e: r._count._all, c: 0 });
  for (const r of byUserCash) counts.set(r.userId, { e: counts.get(r.userId)?.e ?? 0, c: r._count._all });
  const entries: AuditEntry[] = [...counts].map(([userId, n]) => ({
    userId,
    actor: "system",
    action: "system.retention",
    summary: `Removed data older than ${RETENTION_MONTHS} months (before ${fmtDay(cutoffKey)}): ${[
      n.e && `${n.e} expense${n.e === 1 ? "" : "s"}`,
      n.c && `${n.c} money addition${n.c === 1 ? "" : "s"}`,
    ]
      .filter(Boolean)
      .join(", ")}`,
    details: { cutoff: cutoffKey, expensesRemoved: n.e, cashRemoved: n.c },
  }));
  await audit(entries);
  console.info(`[retention] removed ${expenses.count} expenses, ${cash.count} cash entries, ${logs.count} log rows before ${cutoffKey}`);
  return { expenses: expenses.count, cash: cash.count, logs: logs.count };
}

/** New data can't be dated before the kept history (it would be deleted). */
export function assertWithinRetention(dateKey: string, what: string) {
  const cutoff = retentionCutoffKey();
  if (dateKey < cutoff) {
    throw new HttpError(
      400,
      `${what} can't be before ${formatDateKey(cutoff, "d MMM yyyy")}. Totalio keeps the last ${RETENTION_MONTHS} months of history.`,
    );
  }
}

/** Expenses (and the start of money periods) can't be in the future. */
export function assertNotFuture(dateKey: string, what: string) {
  if (dateKey > latestTodayKey()) throw new HttpError(400, `${what} can't be in the future.`);
}
