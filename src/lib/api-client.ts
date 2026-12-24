import { EMERGENCY_STATUS } from "./notices";
import { RETRY_DELAYS, canRetryWrite, isWriteMethod, newIdempotencyKey, retryStatus, wait } from "./retry-policy";

/** Typed fetch wrapper for the app's own API. Throws ApiRequestError with the server's message. */
export class ApiRequestError extends Error {
  status: number;
  details?: unknown;
  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export async function api<T>(url: string, init: RequestInit & { json?: unknown; idempotencyKey?: string } = {}): Promise<T> {
  const { json, headers, idempotencyKey, ...rest } = init;
  // A dropped connection or a brief server outage is retried (see lib/retry-policy.ts);
  // a save keeps one Idempotency-Key across its tries, so the server applies it once.
  const write = isWriteMethod(rest.method);
  const retry = !write || canRetryWrite(url);
  const key = write && retry ? (idempotencyKey ?? newIdempotencyKey()) : undefined;
  let res: Response;
  for (let attempt = 0; ; attempt++) {
    const more = retry && attempt < RETRY_DELAYS.length && !rest.signal?.aborted;
    try {
      res = await fetch(url, {
        ...rest,
        headers: { ...(json !== undefined ? { "Content-Type": "application/json" } : {}), ...(key ? { "Idempotency-Key": key } : {}), ...headers },
        body: json !== undefined ? JSON.stringify(json) : rest.body,
        cache: "no-store",
      });
    } catch {
      const offline = typeof navigator !== "undefined" && navigator.onLine === false;
      if (more && !offline) {
        await wait(RETRY_DELAYS[attempt]);
        continue;
      }
      throw new ApiRequestError(0, offline ? "You're offline. Check your connection and try again." : "Network error. Check your connection and try again.");
    }
    if (more && retryStatus(res.status, write)) {
      await wait(RETRY_DELAYS[attempt]);
      continue;
    }
    break;
  }
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    /* non-JSON */
  }
  if (!res.ok) {
    // Session missing or expired: go to sign-in (auth endpoints report their own 401s).
    if (res.status === 401 && typeof window !== "undefined") {
      if (url.startsWith("/api/admin/") && url !== "/api/admin/login") {
        window.location.reload(); // admin session expired: the admin area shows its sign-in again
        return new Promise<T>(() => {});
      }
      if (!url.startsWith("/api/auth/") && !url.startsWith("/api/admin/")) {
        window.location.assign("/login?reason=expired");
        return new Promise<T>(() => {}); // never settles; the page is navigating away
      }
    }
    // Emergency mode (admin › Site): the page swaps to its message.
    if (res.status === EMERGENCY_STATUS && typeof window !== "undefined") {
      const e = (data as { details?: { emergency?: unknown } } | null)?.details?.emergency;
      if (e) window.dispatchEvent(new CustomEvent("totalio:emergency", { detail: e }));
    }
    // Plan ended: let the app swap to the payment screen.
    if (res.status === 402 && typeof window !== "undefined") window.dispatchEvent(new Event("totalio:billing"));
    const msg = (data as { error?: string } | null)?.error ?? `Request failed (${res.status})`;
    throw new ApiRequestError(res.status, msg, (data as { details?: unknown } | null)?.details);
  }
  return data as T;
}

export function qs(params: Record<string, string | number | null | undefined | string[]>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === null || v === undefined || v === "") continue;
    if (Array.isArray(v)) {
      if (v.length) sp.set(k, v.join(","));
    } else sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}

export function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message;
  return "Something went wrong.";
}
