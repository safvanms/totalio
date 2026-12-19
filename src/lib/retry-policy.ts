/*
 * When the website and the app send a request again by themselves (src/lib/api-client.ts,
 * mobile/src/lib/api.ts). Phones drop connections (a socket that went stale while the app
 * was in the background, a tower handover), and the server can be briefly unavailable
 * while it wakes up; a quick second try fixes both, so people never see those failures.
 *
 * Saves are retried too: every try of one save carries the same Idempotency-Key, and the
 * server applies a key once (src/lib/server/idempotency.ts), so nothing is saved twice.
 */

/** Pauses before the 2nd, 3rd and 4th try. */
export const RETRY_DELAYS = [400, 1000, 2500];

/** Sign-in, sign-up, admin and a few public endpoints don't take a key: their saves are never repeated. */
export function canRetryWrite(path: string): boolean {
  const p = path.replace(/^https?:\/\/[^/]+/, "");
  return !/^\/api\/(auth|admin|devices|waitlist)(\/|\?|$)/.test(p);
}

export const isWriteMethod = (method: string | undefined) => !!method && !["GET", "HEAD", "OPTIONS"].includes(method.toUpperCase());

/**
 * Should an answer with this status be tried again?
 * 502/503/504: the server (or the platform in front of it) couldn't answer: always.
 * 500: for reads only. A save that failed half-way is not run again on its own.
 */
export function retryStatus(status: number, write: boolean): boolean {
  if (status === 502 || status === 503 || status === 504) return true;
  return status === 500 && !write;
}

/** A random key for one save (the same for all its tries). */
export function newIdempotencyKey(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  let s = "";
  for (let i = 0; i < 4; i++) s += Math.floor(Math.random() * 0x100000000).toString(16).padStart(8, "0");
  return s;
}

export const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
