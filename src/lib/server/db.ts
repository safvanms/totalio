import { PrismaClient } from "@prisma/client";
import { isTransientDbError } from "./db-errors";
import { countQuery } from "./db-usage";

export { isTransientDbError };

// Accept the connection-string names that hosting integrations create
// (same fallbacks as scripts/vercel-build.mjs).
const env = process.env;
env.DATABASE_URL ||= env.POSTGRES_PRISMA_URL || env.POSTGRES_URL || "";
env.DIRECT_URL ||= env.DATABASE_URL_UNPOOLED || env.POSTGRES_URL_NON_POOLING || env.DATABASE_URL;

/*
 * Production runs on serverless functions against a pooled Postgres (Neon) that
 * sleeps when idle. Left at Prisma's defaults, that gives occasional failures:
 *  - waking the database can take longer than the 5s connect timeout;
 *  - a transaction gets only 2s to start, easily missed while the database wakes;
 *  - the pooler (PgBouncer) needs `pgbouncer=true`, or prepared statements clash now and then;
 *  - a connection the pooler dropped while the function was frozen fails the next query, or worse,
 *    hangs: with no socket timeout a dead connection can keep a page loading for a minute or more.
 * So: longer connect timeouts, a socket timeout (a hung query fails and is retried on a fresh
 * connection), `pgbouncer=true` on pooled URLs, and a short retry for errors that mean "the query
 * never ran" (and, for reads, any dropped connection).
 */

/**
 * Prisma Postgres gives every database two addresses with the same credentials: `db.prisma.io`
 * (direct: few connections, meant for migrations and Studio) and `pooled.db.prisma.io` (a pooler
 * that shares a small set of real connections between many app instances). Serverless functions
 * each open their own connections, so on the direct address they soon fill every slot ("too many
 * connections for role …"), which also locks out Studio. The app therefore talks to the pooled
 * address; migrations keep using DIRECT_URL. Set DB_USE_POOLER=0 to turn the switch off.
 */
export function pooledUrl(url: string): string {
  if (!/^postgres(ql)?:\/\//.test(url) || process.env.DB_USE_POOLER === "0") return url;
  try {
    const u = new URL(url);
    if (u.hostname.toLowerCase() !== "db.prisma.io") return url;
    u.hostname = "pooled.db.prisma.io";
    return u.toString();
  } catch {
    return url;
  }
}

/** The Postgres URL with safe defaults added (only where the URL doesn't set them). */
export function hardenUrl(url: string, opts: { connectionLimit?: number } = {}): string {
  if (!/^postgres(ql)?:\/\//.test(url)) return url;
  try {
    const u = new URL(url);
    const set = (k: string, v: string) => {
      if (!u.searchParams.has(k)) u.searchParams.set(k, v);
    };
    set("connect_timeout", "15");
    set("pool_timeout", "10");
    set("socket_timeout", "30");
    // A small pool per server instance: many instances share the database's connection slots.
    if (opts.connectionLimit) set("connection_limit", String(opts.connectionLimit));
    if (/-pooler\.|pooler|pooled\.|pgbouncer/i.test(u.hostname) || u.port === "6543") set("pgbouncer", "true");
    return u.toString();
  } catch {
    return url;
  }
}

const READS = new Set(["findUnique", "findUniqueOrThrow", "findFirst", "findFirstOrThrow", "findMany", "count", "aggregate", "groupBy", "$queryRaw", "$queryRawUnsafe"]);

const DELAYS = [250, 800, 2000];
/** "Too many connections" clears as other instances finish: wait a little longer for it. */
const BUSY_DELAYS = [400, 1200, 2500, 4000];
const BUSY = /too many (connections|clients)|remaining connection slots are reserved/i;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** On serverless, connections per instance (pooled address / direct address). */
const SERVERLESS = !!(env.VERCEL || env.AWS_LAMBDA_FUNCTION_NAME);
const LIMIT_POOLED = SERVERLESS ? 5 : undefined;
const LIMIT_DIRECT = SERVERLESS ? 2 : undefined;

function createClient(url: string | undefined, onGiveUp: (e: unknown) => void) {
  const base = new PrismaClient({
    log: ["error"],
    ...(url && url !== env.DATABASE_URL ? { datasourceUrl: url } : {}),
    // Room to start a transaction while the database wakes up (defaults: 2s / 5s).
    transactionOptions: { maxWait: 10_000, timeout: 20_000 },
  });
  const extended = base.$extends({
    query: {
      async $allOperations({ operation, args, query }) {
        const read = READS.has(operation);
        for (let attempt = 0; ; attempt++) {
          countQuery(); // each try is a database operation (db-usage.ts)
          try {
            return await query(args);
          } catch (e) {
            const delays = BUSY.test(String((e as Error)?.message ?? "")) ? BUSY_DELAYS : DELAYS;
            if (!isTransientDbError(e, read)) throw e;
            if (attempt >= delays.length) {
              onGiveUp(e);
              throw e;
            }
            console.warn(`[db] ${operation} failed (${(e as Error).message?.split("\n").pop()?.slice(0, 120)}), retry ${attempt + 1}`);
            await sleep(delays[attempt]);
          }
        }
      },
    },
  }) as unknown as PrismaClient; // the extension only wraps queries; models and types are unchanged

  // Interactive transactions (`$transaction(async (tx) => …)`) don't pass through the hook above:
  // retry one that couldn't start. It never ran, so running it again is safe.
  const tx = extended.$transaction.bind(extended) as (...a: unknown[]) => Promise<unknown>;
  const $transaction = async (...a: unknown[]) => {
    if (typeof a[0] !== "function") return tx(...a); // the array form is retried per query
    for (let attempt = 0; ; attempt++) {
      try {
        return await tx(...a);
      } catch (e) {
        if (!isTransientDbError(e, false)) throw e;
        if (attempt >= DELAYS.length) {
          onGiveUp(e);
          throw e;
        }
        console.warn(`[db] transaction couldn't start, retry ${attempt + 1}`);
        await sleep(DELAYS[attempt]);
      }
    }
  };
  return new Proxy(extended, {
    get(target, prop) {
      if (prop === "$transaction") return $transaction;
      const v = Reflect.get(target, prop);
      return typeof v === "function" ? v.bind(target) : v;
    },
  });
}

/*
 * Self-repair: two clients when the app runs on the pooled address (main) with the direct one as
 * a backup. If a query still can't get a connection after its retries, the next requests use the
 * other address for 5 minutes, then the pooled one is tried again. The failed request itself
 * answers "busy, try again in a moment" (http.ts), and the app retries it.
 */
const SWITCH_FOR_MS = 5 * 60_000;

function createDb(): PrismaClient {
  const raw = env.DATABASE_URL || undefined;
  const pooled = raw ? pooledUrl(raw) : undefined;
  const hasBackup = !!raw && pooled !== raw;
  let useBackupUntil = 0;
  let lastSwitch = 0;
  const giveUp = (which: "main" | "backup") => (e: unknown) => {
    if (!hasBackup) return;
    const now = Date.now();
    if (now - lastSwitch < 15_000) return; // just switched: give it a moment
    lastSwitch = now;
    useBackupUntil = which === "main" ? now + SWITCH_FOR_MS : 0;
    console.error(`[db] ${which === "main" ? "pooled" : "direct"} address keeps failing (${String((e as Error)?.message ?? e).split("\n").pop()?.slice(0, 120)}); using the ${which === "main" ? "direct" : "pooled"} address${which === "main" ? " for 5 minutes" : ""}`);
  };
  const main = createClient(raw ? hardenUrl(pooled!, { connectionLimit: LIMIT_POOLED }) : undefined, giveUp("main"));
  if (!hasBackup) return main;
  let backup: PrismaClient | undefined;
  const current = () => {
    if (Date.now() >= useBackupUntil) return main;
    return (backup ??= createClient(hardenUrl(raw!, { connectionLimit: LIMIT_DIRECT }), giveUp("backup")));
  };
  return new Proxy(main, {
    get(_t, prop) {
      const c = current();
      const v = Reflect.get(c, prop);
      return typeof v === "function" ? v.bind(c) : v;
    },
  });
}

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? createDb();

// One client per server instance (dev reloads reuse it; on Vercel each warm function keeps it).
globalForPrisma.prisma = prisma;
