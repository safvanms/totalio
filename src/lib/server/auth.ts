import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { prisma } from "./db";
import { HttpError, route } from "./http";

export const SESSION_COOKIE = "totalio_session";
const SESSION_DAYS = 30;
/** Sessions are extended when used and closer than this to expiry. */
const RENEW_WITHIN_DAYS = 15;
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
  return {
    ip: clean(h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip"), 64),
    country: clean(h.get("x-vercel-ip-country"), 8),
    region: clean(h.get("x-vercel-ip-country-region"), 16),
    city: clean(h.get("x-vercel-ip-city"), 80),
  };
}

/**
 * Creates a session row and sets the cookie. `viaAdmin` sessions (the admin
 * opening someone's account) are short-lived and don't count as a sign-in.
 */
/** How a session started (shown to the admin on the user's devices). */
export type SignInMethod = "password" | "signup" | "google" | "apple" | "reset" | "demo" | "admin";

export async function startSession(userId: string, opts: { viaAdmin?: boolean; method?: SignInMethod } = {}) {
  // Admin paused sign-ins: no new sessions (the admin's "Open their account" and the demo of someone already signed in still work).
  if (!opts.viaAdmin && opts.method !== "demo") await (await import("./site-controls")).assertSignInsOpen();
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + (opts.viaAdmin ? ADMIN_VIEW_HOURS * 3_600_000 : SESSION_DAYS * 86_400_000));
  const h = await headers();
  const ua = h.get("user-agent")?.slice(0, 200) ?? null;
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
        data: { lastLoginAt: new Date(), lastLoginIp: place.ip, lastLoginCountry: place.country, lastLoginRegion: place.region, lastLoginCity: place.city },
      }),
    ]);
  (await cookies()).set(SESSION_COOKIE, token, cookieOptions(expiresAt));
}

/** Ends the current session (if any) and clears the cookie. */
export async function endSession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await prisma.session.deleteMany({ where: { tokenHash: sha256(token) } });
  jar.delete(SESSION_COOKIE);
}

/**
 * The signed-in user for this request, or null. Cached per request.
 * Expired sessions are removed; active ones are renewed (sliding expiry).
 */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const session = await prisma.session.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: { select: { id: true, email: true, name: true, suspended: true, isDemo: true, createdAt: true, emailPending: true, demoPromptSeenAt: true } } },
  });
  if (!session || session.user.suspended) return null;
  if (session.expiresAt.getTime() < Date.now()) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
    return null;
  }
  if (!session.viaAdmin && session.expiresAt.getTime() - Date.now() < RENEW_WITHIN_DAYS * 86_400_000) {
    const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
    await prisma.session.update({ where: { id: session.id }, data: { expiresAt } }).catch(() => {});
    try {
      jar.set(SESSION_COOKIE, token, cookieOptions(expiresAt));
    } catch {
      /* cookies are read-only while rendering a page; the API will renew it */
    }
  }
  const { id, email, name, isDemo, createdAt, emailPending, demoPromptSeenAt } = session.user;
  return {
    id,
    email,
    name,
    viaAdmin: session.viaAdmin,
    isDemo,
    createdAt: createdAt.toISOString(),
    emailPending,
    demoPromptSeen: !!demoPromptSeenAt,
  };
});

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
    // Deletes data older than 13 months (throttled; usually a no-op).
    await (await import("./retention")).maybePurgeOldData();
    // Free plan over and not paid: only paying, account and data download work (402 otherwise).
    await (await import("./billing")).assertCanUse(user, req);
    return fn(req, ctx, user);
  });
}

/** Sign out everywhere except (optionally) the current session. */
export async function endOtherSessions(userId: string) {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  await prisma.session.deleteMany({
    where: { userId, ...(token ? { NOT: { tokenHash: sha256(token) } } : {}) },
  });
}

export async function purgeExpiredSessions() {
  await prisma.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
}
