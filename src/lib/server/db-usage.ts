// No "server-only" or Next imports: db.ts (also used by scripts and tests) imports this.
import { AsyncLocalStorage } from "node:async_hooks";

/*
 * Database calls counted per feature, to see what uses Prisma's monthly operations.
 *
 * Every query the app sends (db.ts) adds one to the feature that asked for it: the API route
 * (method and path, ids folded into ":id"), or "Pages and background" for page loads and jobs.
 * Each server keeps its counts in memory and adds them to the day's row (SiteSetting
 * "db-usage:YYYY-MM-DD", India time) at most every 30 minutes, after a response (2 queries).
 * A server that shuts down loses what it hadn't saved yet, so the totals run a little under
 * Prisma's own count, which is the one that bills. /admin › Site shows them.
 */

const KEY_PREFIX = "db-usage:";
const SAVE_EVERY_MS = 30 * 60_000;
const DAYS_KEPT = 30;
export const OTHER = "Pages and background";
const SELF = "Usage counter (these numbers)";

export interface UsageDay {
  day: string;
  total: number;
  byRoute: Record<string, number>;
}

const label = new AsyncLocalStorage<string>();
let counts = new Map<string, number>();
let unsaved = 0;
let lastSave = Date.now();
let saving = false;

/** India date (yyyy-mm-dd), the day the counts belong to. */
export const usageDay = (at = Date.now()) => new Date(at + 5.5 * 3_600_000).toISOString().slice(0, 10);

/** "GET /api/expenses/:id": the feature a request counts under. */
export function routeLabel(req: Request): string {
  let path = "/";
  try {
    path = new URL(req.url).pathname;
  } catch {
    /* keep "/" */
  }
  const parts = path.split("/").map((s) => (/^\d+$/.test(s) || /^[0-9a-f-]{16,}$/i.test(s) || /^c[a-z0-9]{20,}$/i.test(s) ? ":id" : s));
  return `${req.method} ${parts.join("/").slice(0, 80)}`;
}

/** Runs a request with its feature name, so its queries are counted under it. */
export function withUsageLabel<T>(name: string, fn: () => T): T {
  return label.run(name, fn);
}

/** One query was sent (called from db.ts). */
export function countQuery() {
  const name = label.getStore() ?? OTHER;
  counts.set(name, (counts.get(name) ?? 0) + 1);
  unsaved++;
}

const parse = (value: string | undefined, day: string): UsageDay => {
  try {
    const v = JSON.parse(value ?? "") as UsageDay;
    if (typeof v.total === "number" && v.byRoute) return { day, total: v.total, byRoute: v.byRoute };
  } catch {
    /* start again */
  }
  return { day, total: 0, byRoute: {} };
};

function add(into: UsageDay, from: Map<string, number>) {
  for (const [k, n] of from) {
    into.byRoute[k] = (into.byRoute[k] ?? 0) + n;
    into.total += n;
  }
  return into;
}

/**
 * The job that saves this server's counts, when it's due (http.ts runs it after the response,
 * so it never delays one); null when not due.
 */
export function usageSaveDue(): (() => Promise<void>) | null {
  if (saving || !unsaved || Date.now() - lastSave < SAVE_EVERY_MS || process.env.NODE_ENV === "test") return null;
  saving = true;
  lastSave = Date.now();
  return () => withUsageLabel(SELF, save);
}

/** The job couldn't be scheduled (outside a request): try again later. */
export function usageSaveSkipped() {
  saving = false;
}

async function save() {
  const batch = counts;
  counts = new Map();
  unsaved = 0;
  try {
    const { prisma } = await import("./db");
    const day = usageDay();
    const key = KEY_PREFIX + day;
    const row = await prisma.siteSetting.findUnique({ where: { key } });
    const value = JSON.stringify(add(parse(row?.value, day), batch));
    await prisma.siteSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
  } catch (e) {
    // Not saved: keep the counts for the next try.
    for (const [k, n] of batch) counts.set(k, (counts.get(k) ?? 0) + n);
    unsaved += [...batch.values()].reduce((a, b) => a + b, 0);
    console.warn("[db-usage] couldn't save the counts:", (e as Error).message?.split("\n").pop()?.slice(0, 120));
  } finally {
    saving = false;
  }
}

/** The last `days` days, newest first, with this server's unsaved counts added to today. */
export async function usageDays(days = 7): Promise<UsageDay[]> {
  const { prisma } = await import("./db");
  const keys = Array.from({ length: days }, (_, i) => usageDay(Date.now() - i * 86_400_000));
  const rows = await prisma.siteSetting.findMany({ where: { key: { in: keys.map((d) => KEY_PREFIX + d) } } });
  const byKey = new Map(rows.map((r) => [r.key, r.value]));
  return keys.map((day, i) => {
    const d = parse(byKey.get(KEY_PREFIX + day), day);
    return i === 0 ? add(d, counts) : d;
  });
}

/** Removes days older than a month (daily cron). */
export async function purgeOldUsage() {
  const { prisma } = await import("./db");
  const cutoff = KEY_PREFIX + usageDay(Date.now() - DAYS_KEPT * 86_400_000);
  await prisma.siteSetting.deleteMany({ where: { key: { startsWith: KEY_PREFIX, lt: cutoff } } });
}
