import { API_URL, CLIENT_ID } from "./config";
import { emit } from "./events";

/*
 * Typed fetch for the Totalio API, the same contract as the website's
 * src/lib/api-client.ts (so the data hooks are the same): JSON in/out,
 * ApiRequestError with the server's message. Differences on the phone:
 *  - the session token goes in an Authorization header (from the secure store);
 *  - X-Totalio-Client marks the app, so sign-in answers carry the token;
 *  - 401 → "session-expired" (back to sign-in), 402 → "billing" (payment screen).
 * Status 0 means no network: callers may queue the write (lib/outbox.ts).
 */
export class ApiRequestError extends Error {
  status: number;
  details?: unknown;
  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

let token: string | null = null;
/** Set by the auth store when a session starts or ends. */
export function setApiToken(t: string | null) {
  token = t;
}
export const getApiToken = () => token;

const TIMEOUT_MS = 30_000;

export interface ApiInit extends Omit<RequestInit, "body"> {
  json?: unknown;
  body?: BodyInit | null;
  /** Don't treat 401 as an expired session (sign-in endpoints) */
  quiet401?: boolean;
  timeoutMs?: number;
}

export async function api<T>(path: string, init: ApiInit = {}): Promise<T> {
  const { json, headers, quiet401, timeoutMs, ...rest } = init;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs ?? TIMEOUT_MS);
  const outer = rest.signal;
  outer?.addEventListener?.("abort", () => ctrl.abort());
  let res: Response;
  try {
    res = await fetch(path.startsWith("http") ? path : `${API_URL}${path}`, {
      ...rest,
      signal: ctrl.signal,
      headers: {
        Accept: "application/json",
        "X-Totalio-Client": CLIENT_ID,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(json !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(headers as Record<string, string> | undefined),
      },
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    });
  } catch {
    throw new ApiRequestError(0, outer?.aborted ? "Cancelled." : "Network error. Check your connection and try again.");
  } finally {
    clearTimeout(timer);
  }
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    /* non-JSON */
  }
  if (!res.ok) {
    if (res.status === 401 && !quiet401 && !path.startsWith("/api/auth/") && token) emit("session-expired");
    if (res.status === 402) emit("billing");
    const msg = (data as { error?: string } | null)?.error ?? `Request failed (${res.status})`;
    throw new ApiRequestError(res.status, msg, (data as { details?: unknown } | null)?.details);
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
