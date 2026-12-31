import { API_URL, CLIENT_ID } from "./config";
import { emit } from "./events";
import { kv, KEYS } from "./storage";
import { EMERGENCY_STATUS } from "@/lib/notices";
import { RETRY_DELAYS, canRetryWrite, isWriteMethod, newIdempotencyKey, retryStatus, wait } from "@/lib/retry-policy";
import { OFFLINE, SERVER_SLOW, SERVER_UNREACHABLE, failedMessage, isServerTrouble } from "@/lib/server-status";
import { onlineManager } from "@tanstack/react-query";

/*
 * Typed fetch for the Totalio API, the same contract as the website's
 * src/lib/api-client.ts (so the data hooks are the same): JSON in/out,
 * ApiRequestError with the server's message. Differences on the phone:
 *  - the session token goes in an Authorization header (from the secure store);
 *  - X-Totalio-Client marks the app, so sign-in answers carry the token;
 *  - 401 → "session-expired" (back to sign-in), 402 → "billing" (payment screen),
 *    423 → "emergency" (emergency mode: the app shows only its message).
 * Status 0 means no network: callers may queue the write (lib/outbox.ts).
 */
export class ApiRequestError extends Error {
  status: number;
  details?: unknown;
  /** The request that failed (shown in dev builds on error cards). */
  url?: string;
  constructor(status: number, message: string, details?: unknown, url?: string) {
    super(message);
    this.status = status;
    this.details = details;
    this.url = url;
  }
}

let token: string | null = null;
/**
 * Counts session changes (sign-in, sign-out, demo). A request remembers the session it
 * was sent for, and its answer is thrown away if the session changed while it was out:
 * one account's data must never land in another account's screens or cache.
 */
let session = 0;
/** Set by the auth store when a session starts or ends. */
export function setApiToken(t: string | null) {
  if (t !== token) session++;
  token = t;
}
export const getApiToken = () => token;

let serverDown = false;
/** Emits "server-down" / "server-up" when the server stops or starts answering (the bar in banners.tsx). */
function setServerDown(down: boolean) {
  if (down === serverDown) return;
  serverDown = down;
  emit(down ? "server-down" : "server-up");
}
export const isServerDown = () => serverDown;
/** The bar's own health check saw the server answer again. */
export const markServerUp = () => setServerDown(false);
export const getApiSession = () => session;

/** Status of an answer dropped because the account changed while it was on its way (see `session`). */
export const SESSION_CHANGED = 499;

// Dev: the local Next.js server compiles each API route on its first call, which can take ~30 s.
const TIMEOUT_MS = __DEV__ ? 90_000 : 30_000;

export interface ApiInit extends Omit<RequestInit, "body"> {
  json?: unknown;
  body?: BodyInit | null;
  /** Don't treat 401 as an expired session (sign-in endpoints) */
  quiet401?: boolean;
  timeoutMs?: number;
  /** One save's key for all its tries (the outbox passes its own, so a re-sent item is applied once). */
  idempotencyKey?: string;
}

const pushToken = () => {
  try {
    return kv.get(KEYS.pushToken);
  } catch {
    return null;
  }
};

export async function api<T>(path: string, init: ApiInit = {}): Promise<T> {
  const { json, headers, quiet401, timeoutMs, idempotencyKey, ...rest } = init;
  const outer = rest.signal;
  // A dropped connection (common right after the app comes back from the background), a
  // timeout or a brief server outage is retried (see @/lib/retry-policy); a save keeps one
  // Idempotency-Key across its tries, so the server applies it once.
  const write = isWriteMethod(rest.method);
  const retry = !write || canRetryWrite(path);
  const key = write && retry ? (idempotencyKey ?? newIdempotencyKey()) : undefined;
  let timeouts = 0;
  let res: Response;
  const url = path.startsWith("http") ? path : `${API_URL}${path}`;
  // Every try goes out with the session it started with (a sign-out or switch mid-way never moves it to another account).
  const mySession = session;
  const myToken = token;
  const changed = () => new ApiRequestError(SESSION_CHANGED, "You switched accounts. Please try again.", undefined, url);
  for (let attempt = 0; ; attempt++) {
    if (session !== mySession) throw changed();
    const ctrl = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      ctrl.abort();
    }, timeoutMs ?? TIMEOUT_MS);
    const onAbort = () => ctrl.abort();
    outer?.addEventListener?.("abort", onAbort);
    // A slow server is waited for twice at most; quick failures get every retry.
    const more = retry && attempt < RETRY_DELAYS.length && !outer?.aborted;
    try {
      res = await fetch(url, {
        ...rest,
        signal: ctrl.signal,
        headers: {
          Accept: "application/json",
          "X-Totalio-Client": CLIENT_ID,
          ...(myToken ? { Authorization: `Bearer ${myToken}` } : {}),
          ...(json !== undefined ? { "Content-Type": "application/json" } : {}),
          ...(key ? { "Idempotency-Key": key } : {}),
          // This phone's push token: a notification about what it just did (a Savings milestone) skips it.
          ...(pushToken() ? { "X-Push-Token": pushToken()! } : {}),
          ...(headers as Record<string, string> | undefined),
        },
        body: json !== undefined ? JSON.stringify(json) : rest.body,
      });
    } catch {
      if (outer?.aborted) throw new ApiRequestError(0, "Cancelled.", undefined, url);
      if (timedOut) timeouts++;
      if (more && timeouts < 2) {
        await wait(RETRY_DELAYS[attempt]);
        continue;
      }
      // The phone is online but got no answer: the problem is on our side, so say that.
      const online = onlineManager.isOnline();
      if (online) setServerDown(true);
      throw new ApiRequestError(0, !online ? OFFLINE : timeouts ? SERVER_SLOW : SERVER_UNREACHABLE, undefined, url);
    } finally {
      clearTimeout(timer);
      outer?.removeEventListener?.("abort", onAbort);
    }
    if (more && retryStatus(res.status, write)) {
      await wait(RETRY_DELAYS[attempt]);
      continue;
    }
    break;
  }
  setServerDown(isServerTrouble(res.status));
  const text = await res.text();
  if (session !== mySession) throw changed();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    /* non-JSON */
  }
  if (!res.ok) {
    if (res.status === 401 && !quiet401 && !path.startsWith("/api/auth/") && myToken) emit("session-expired");
    if (res.status === 402) emit("billing");
    if (res.status === EMERGENCY_STATUS) emit("emergency");
    const msg = failedMessage(res.status, (data as { error?: string } | null)?.error);
    throw new ApiRequestError(res.status, msg, (data as { details?: unknown } | null)?.details, url);
  }
  return data as T;
}

export function qs(params: Record<string, string | number | null | undefined | string[]>): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(params)) {
    if (v === null || v === undefined || v === "") continue;
    if (Array.isArray(v)) {
      if (v.length) parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(v.join(","))}`);
    } else parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  }
  return parts.length ? `?${parts.join("&")}` : "";
}

export function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message;
  return "Something went wrong.";
}

/** True for "no connection" failures (the write can be queued and retried). */
export const isOffline = (e: unknown) => e instanceof ApiRequestError && e.status === 0;

/** True when the save never got through: no connection, or the server couldn't answer (it can be queued and sent later). */
export const notDelivered = (e: unknown) => e instanceof ApiRequestError && e.message !== "Cancelled." && (e.status === 0 || isServerTrouble(e.status));
