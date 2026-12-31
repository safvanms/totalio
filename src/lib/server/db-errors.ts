import { Prisma } from "@prisma/client";

/*
 * Database errors that mean "try again in a moment". No database client here, so the API's
 * error handler (http.ts) can use it without loading one. db.ts retries queries with it;
 * http.ts answers 503 "server busy" for what still fails, instead of a vague 500.
 */

/** Errors that mean the query never reached the database: safe to retry, even for writes. */
const NOT_STARTED = /Can't reach database server|Timed out fetching a new connection|Unable to start a transaction in the given time|Connection refused|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|database system is (starting up|shutting down)|too many (connections|clients)|remaining connection slots are reserved|Tenant or user not found|Couldn't connect to compute node|compute node|Control plane request failed|endpoint is disabled/i;
/** A connection that broke during the query: retried for reads only (a write may have been applied). */
const DROPPED = /Server has closed the connection|Connection reset|ECONNRESET|EPIPE|terminating connection|connection (closed|terminated)|prepared statement .* (already exists|does not exist)|Error in PostgreSQL connection|socket hang up|Timed out during query execution|Operation timed out|socket timeout/i;
// P1000 (login refused) never ran either: retried briefly, then db.ts switches address.
const NOT_STARTED_CODES = new Set(["P1000", "P1001", "P1002", "P2024"]);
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
