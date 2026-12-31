import { Prisma, PrismaClient } from "@prisma/client";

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

/** The pooled Postgres URL with safe defaults added (only where the URL doesn't set them). */
export function hardenUrl(url: string): string {
  if (!/^postgres(ql)?:\/\//.test(url)) return url;
  try {
    const u = new URL(url);
    const set = (k: string, v: string) => {
      if (!u.searchParams.has(k)) u.searchParams.set(k, v);
    };
    set("connect_timeout", "15");
    set("pool_timeout", "10");
    set("socket_timeout", "30");
    if (/-pooler\.|pooler|pgbouncer/i.test(u.hostname) || u.port === "6543") set("pgbouncer", "true");
    return u.toString();
  } catch {
    return url;
  }
}

const READS = new Set(["findUnique", "findUniqueOrThrow", "findFirst", "findFirstOrThrow", "findMany", "count", "aggregate", "groupBy", "$queryRaw", "$queryRawUnsafe"]);

/** Errors that mean the query never reached the database: safe to retry, even for writes. */
const NOT_STARTED = /Can't reach database server|Timed out fetching a new connection|Unable to start a transaction in the given time|Connection refused|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|database system is (starting up|shutting down)|too many (connections|clients)|Tenant or user not found|Couldn't connect to compute node|compute node|Control plane request failed|endpoint is disabled/i;
/** A connection that broke during the query: retried for reads only (a write may have been applied). */
const DROPPED = /Server has closed the connection|Connection reset|ECONNRESET|EPIPE|terminating connection|connection (closed|terminated)|prepared statement .* (already exists|does not exist)|Error in PostgreSQL connection|socket hang up|Timed out during query execution|Operation timed out|socket timeout/i;
const NOT_STARTED_CODES = new Set(["P1001", "P1002", "P2024"]);
const DROPPED_CODES = new Set(["P1008", "P1017"]);

export function isTransientDbError(e: unknown, read: boolean): boolean {
  if (!e || typeof e !== "object") return false;
  const code = (e as { code?: string; errorCode?: string }).code ?? (e as { errorCode?: string }).errorCode ?? "";
  const msg = String((e as Error).message ?? "");
  if (e instanceof Prisma.PrismaClientInitializationError) return true; // couldn't connect at all
  if (NOT_STARTED_CODES.has(code) || NOT_STARTED.test(msg)) return true;
  if (code === "P2028" && /Unable to start/i.test(msg)) return true;
  return read && (DROPPED_CODES.has(code) || DROPPED.test(msg));
}

const DELAYS = [250, 800, 2000];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function createClient() {
  const url = env.DATABASE_URL ? hardenUrl(env.DATABASE_URL) : undefined;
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
          try {
            return await query(args);
          } catch (e) {
            if (attempt >= DELAYS.length || !isTransientDbError(e, read)) throw e;
            console.warn(`[db] ${operation} failed (${(e as Error).message?.split("\n").pop()?.slice(0, 120)}), retry ${attempt + 1}`);
            await sleep(DELAYS[attempt]);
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
        if (attempt >= DELAYS.length || !isTransientDbError(e, false)) throw e;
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

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? createClient();

// One client per server instance (dev reloads reuse it; on Vercel each warm function keeps it).
globalForPrisma.prisma = prisma;
