import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { prisma } from "./db";
import { coalesce } from "./coalesce";
import { storedUserAgent } from "@/lib/client-device";
import { HttpError, route } from "./http";

export const SESSION_COOKIE = "totalio_session";
const SESSION_DAYS = 30;
/** Sessions are extended when used and closer than this to expiry. */
const RENEW_WITHIN_DAYS = 15;
/** The plan fields of the signed-in user, loaded with the session (lib/server/billing reads them instead of querying again). */
export interface PlanRow {
  createdAt: Date;
  paidUntil: Date | null;
  trialEndedAt: Date | null;
  expensesAdded: number;
}
const planRows = new WeakMap<object, PlanRow>();
/** The plan fields loaded with this user's session, if this user object came from loadCurrentUser. */
export const planRowOf = (user: object): PlanRow | undefined => planRows.get(user);

/** "Open their account" sessions started from /admin are short and never renewed. */
const ADMIN_VIEW_HOURS = 2;

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  /** This session was opened by the admin, not by the user signing in. */
  viaAdmin: boolean;
  /** Temporary "Try the demo" account (sample data, deleted on exit). */
  isDemo: boolean;
  /** Account created (ISO) */
  createdAt?: string;
  /** Signed up with email and hasn't entered the emailed code yet */
  emailPending?: boolean;
  /** Has already seen (and dismissed) the one-time "Take a demo" welcome prompt */
  demoPromptSeen?: boolean;
}

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/*
 * Mobile apps (iOS / Android, mobile/ in this repo) use the same sessions as the
 * website, but carry the token in an `Authorization: Bearer` header instead of a
 * cookie. They identify themselves with `X-Totalio-Client: mobile/<version>` so
 * sign-in responses return the token in the JSON body (kept in the device's
 * secure keychain/keystore) instead of setting a cookie. A browser page can't
 * send that header cross-site without a CORS preflight, which this API never allows.
 */
export const CLIENT_HEADER = "x-totalio-client";
const BEARER_RE = /^Bearer\s+([A-Za-z0-9_-]{20,100})$/;

/** True when this request comes from the Totalio mobile app. */
export async function isMobileClient(): Promise<boolean> {
  return /^mobile\b/i.test((await headers()).get(CLIENT_HEADER) ?? "");
}

/** The session token of this request: the mobile app's bearer token, else the website's cookie. */
async function requestToken(): Promise<{ token: string; bearer: boolean } | null> {
  const auth = (await headers()).get("authorization");
  const m = auth ? BEARER_RE.exec(auth.trim()) : null;
  if (m) return { token: m[1], bearer: true };
  const cookie = (await cookies()).get(SESSION_COOKIE)?.value;
  return cookie ? { token: cookie, bearer: false } : null;
}

/** Adds the new session token to a sign-in response for the mobile app (startSession returns it only there). */
export function withToken<T extends object>(body: T, token: string | undefined): T & { token?: string } {
  return token ? { ...body, token } : body;
}

export function cookieOptions(expires: Date) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    expires,
  };
}

/**
 * IP address and approximate place of this request. The place comes from the
 * host's IP lookup (Vercel sends it as x-vercel-ip-* headers), so it is only
 * as precise as that: usually the right city, sometimes a nearby one, and
 * missing on localhost.
 */
export function requestPlace(h: Headers) {
  const clean = (v: string | null, max: number) => {
    if (!v) return null;
    let s = v;
    try {
      s = decodeURIComponent(v); // the city header is URL-encoded
    } catch {}
    s = s.trim().slice(0, max);
    return s || null;
  };
  const coord = (v: string | null, limit: number) => {
    const n = v ? Number(v) : NaN;
    return Number.isFinite(n) && Math.abs(n) <= limit && n !== 0 ? Math.round(n * 1000) / 1000 : null;
  };
  return {
    ip: clean(h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip"), 64),
    country: clean(h.get("x-vercel-ip-country"), 8),
    region: clean(h.get("x-vercel-ip-country-region"), 16),
    city: clean(h.get("x-vercel-ip-city"), 80),
    lat: coord(h.get("x-vercel-ip-latitude"), 90),
    lon: coord(h.get("x-vercel-ip-longitude"), 180),
  };
}

/** How a session started (shown to the admin on the user's devices). */
export type SignInMethod = "password" | "signup" | "google" | "apple" | "reset" | "demo" | "admin";

/**
 * Creates a session row and sets the cookie. `viaAdmin` sessions (the admin
 * opening someone's account) are short-lived and don't count as a sign-in.
 * The mobile app gets no cookie: the token is returned instead (undefined for the website).
 */
export async function startSession(userId: string, opts: { viaAdmin?: boolean; method?: SignInMethod } = {}): Promise<string | undefined> {
  // Admin paused sign-ins: no new sessions (the admin's "Open their account" and the demo of someone already signed in still work).
  if (!opts.viaAdmin && opts.method !== "demo") await (await import("./site-controls")).assertSignInsOpen();
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + (opts.viaAdmin ? ADMIN_VIEW_HOURS * 3_600_000 : SESSION_DAYS * 86_400_000));
  const h = await headers();
  const ua = storedUserAgent(h); // the Totalio app is named in it (see lib/client-device)
  const place = requestPlace(h);
  const create = prisma.session.create({
    data: { tokenHash: sha256(token), userId, expiresAt, userAgent: ua, viaAdmin: !!opts.viaAdmin, method: opts.viaAdmin ? "admin" : (opts.method ?? null), ...place },
  });
  if (opts.viaAdmin) await create;
  else
    await prisma.$transaction([
      create,
      prisma.user.update({
        where: { id: userId },
        data: { lastLoginAt: new Date(), lastLoginIp: place.ip, lastLoginCountry: place.country, lastLoginRegion: place.region, lastLoginCity: place.city, lastLoginLat: place.lat, lastLoginLon: place.lon },
      }),
    ]);
  await forgetCurrentUser();
  if (!opts.viaAdmin && (await isMobileClient())) return token;
  (await cookies()).set(SESSION_COOKIE, token, cookieOptions(expiresAt));
  return undefined;
}

/** Ends the current session (if any) and clears the cookie. */
export async function endSession() {
  const current = await requestToken();
  if (current) {
    await prisma.session.deleteMany({ where: { tokenHash: sha256(current.token) } });
    findSession.forget(sha256(current.token));
  }
  if (!current?.bearer) (await cookies()).delete(SESSION_COOKIE);
  await forgetCurrentUser();
}

/**
 * The signed-in user for this request, or null (not cached: see getCurrentUser).
 * Expired sessions are removed; active ones are renewed (sliding expiry).
 */
/*
 * Requests sent together (opening the app sends several at once) share one session lookup and
 * one renewal while it runs (coalesce.ts). Nothing is kept afterwards, so a logout or suspension
 * counts from the very next request, as before.
 */
const findSession = coalesce(
  (tokenHash: string) => tokenHash,
  (tokenHash: string) =>
    prisma.session.findUnique({
      where: { tokenHash },
      // The plan fields come along (same query), so the plan check on every request needs no query of its own.
      include: { user: { select: { id: true, email: true, name: true, suspended: true, isDemo: true, createdAt: true, emailPending: true, demoPromptSeenAt: true, paidUntil: true, trialEndedAt: true, expensesAdded: true } } },
    }),
);
/** After sessions were ended by account (admin sign-out, suspension): nothing from before is shared. */
export const forgetSessionLookups = () => findSession.forgetAll();

const renewSession = coalesce(
  (id: string, _expiresAt: Date) => id,
  async (id: string, expiresAt: Date) => {
    await prisma.session.update({ where: { id }, data: { expiresAt } }).catch(() => {});
  },
);

export async function loadCurrentUser(): Promise<SessionUser | null> {
  const current = await requestToken();
  const token = current?.token;
  if (!current || !token || token.length > 100) return null;
  const session = await findSession(sha256(token));
  if (!session || session.user.suspended) return null;
  if (session.expiresAt.getTime() < Date.now()) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
    return null;
  }
  if (!session.viaAdmin && session.expiresAt.getTime() - Date.now() < RENEW_WITHIN_DAYS * 86_400_000) {
    const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
    await renewSession(session.id, expiresAt);
    // The mobile app keeps its token as it is; only the website's cookie needs the new expiry.
    if (!current.bearer) {
      try {
        (await cookies()).set(SESSION_COOKIE, token, cookieOptions(expiresAt));
      } catch {
        /* cookies are read-only while rendering a page; the API will renew it */
      }
    }
  }
  const { id, email, name, isDemo, createdAt, emailPending, demoPromptSeenAt, paidUntil, trialEndedAt, expensesAdded } = session.user;
  const user: SessionUser = {
    id,
    email,
    name,
    viaAdmin: session.viaAdmin,
    isDemo,
    createdAt: createdAt.toISOString(),
    emailPending,
    demoPromptSeen: !!demoPromptSeenAt,
  };
  // Kept beside the object, not on it: the user object is also sent to the browser and the app.
  planRows.set(user, { createdAt, paidUntil, trialEndedAt, expensesAdded });
  return user;
}

/*
 * One lookup per request. React's cache() only works while a page renders; API routes call
 * getCurrentUser() several times per request (the route, then the activity log), and each
 * call was a database query. So the answer is also kept per request, keyed by the request's
 * headers object. Starting or ending a session clears it (forgetCurrentUser), and a failed
 * lookup isn't kept, so the next call tries again.
 */
const perRequest = new WeakMap<object, Promise<SessionUser | null>>();
async function requestKey(): Promise<object | null> {
  try {
    return await headers();
  } catch {
    return null; // outside a request (scripts, tests)
  }
}
/** Forget this request's remembered user (after its session started or ended). */
async function forgetCurrentUser() {
  const key = await requestKey();
  if (key) perRequest.delete(key);
}

/** The signed-in user for this request, or null. Looked up once per request. */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const key = await requestKey();
  if (!key) return loadCurrentUser();
  let p = perRequest.get(key);
  if (!p) {
    p = loadCurrentUser();
    perRequest.set(key, p);
    p.catch(() => perRequest.delete(key));
  }
  return p;
});

/**
 * For public pages (home, sign-in, pricing, policies), where knowing the user is a nicety: the
 * signed-in user, or null when signed out OR when the database can't be reached right now
 * (waking up, busy). One quick retry first; never throws, so a database hiccup shows the page
 * as signed out instead of a 500 error.
 */
export async function optionalUser(): Promise<SessionUser | null> {
  try {
    return await getCurrentUser();
  } catch (e) {
    console.warn("[auth] couldn't load the user for a public page, retrying", (e as Error)?.message?.slice(0, 160));
  }
  await new Promise((r) => setTimeout(r, 800));
  try {
    return await loadCurrentUser(); // not the per-request cache, which keeps the failure
  } catch (e) {
    console.error("[auth] couldn't load the user for a public page; showing it signed out", (e as Error)?.message?.slice(0, 160));
    return null;
  }
}

/** For API routes: the signed-in user, or a 401. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw new HttpError(401, "Please sign in to continue.");
  return user;
}

/** Route handler that requires a signed-in user and receives it. */
export function authedRoute<C = unknown>(fn: (req: Request, ctx: C, user: SessionUser) => Promise<Response>) {
  return route<C>(async (req, ctx) => {
    const user = await requireUser();
    // New email sign-ups must confirm their address first (account/auth routes still work, e.g. to verify or sign out).
    if (user.emailPending && !user.viaAdmin && !new URL(req.url).pathname.startsWith("/api/auth/")) {
      throw new HttpError(403, "Please verify your email address first. We sent you a code.", { verify: "email" });
    }
    // Data older than 13 months is deleted by the daily cron (api/cron/reminders), not here:
    // checking for it after requests cost database queries on every new server instance.
    // Free plan over and not paid: only paying, account and data download work (402 otherwise).
    await (await import("./billing")).assertCanUse(user, req);
    // A save sent twice (the app retried it) is applied once; the repeat gets the first answer.
    if (new URL(req.url).pathname.startsWith("/api/auth/")) return fn(req, ctx, user);
    return (await import("./idempotency")).withIdempotency(req, user.id, () => fn(req, ctx, user));
  });
}

/** Sign out everywhere except (optionally) the current session. */
export async function endOtherSessions(userId: string) {
  const token = (await requestToken())?.token;
  await prisma.session.deleteMany({
    where: { userId, ...(token ? { NOT: { tokenHash: sha256(token) } } : {}) },
  });
  forgetSessionLookups();
}

export async function purgeExpiredSessions() {
  await prisma.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
}
