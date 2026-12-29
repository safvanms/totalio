import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { createRemoteJWKSet, importPKCS8, jwtVerify, SignJWT, type JWTPayload } from "jose";
import { prisma } from "./db";
import { audit } from "./audit";
import { HttpError } from "./http";
import { createUserTx } from "./accounts";
import { getCurrentUser, requireUser, startSession, type SessionUser } from "./auth";
import { getSignInPause } from "./site-controls";
import { SIGNUP_COOKIE } from "@/lib/tracking";

/*
 * "Continue with Google / Apple" (OpenID Connect, authorization-code flow).
 *
 *  1. /api/auth/oauth/{provider}           creates a server-side OAuthState row
 *     (state, nonce, PKCE verifier), puts the random state in a short-lived
 *     HttpOnly cookie and redirects to the provider.
 *  2. /api/auth/oauth/{provider}/callback  checks that the state from the
 *     provider matches both the cookie and an unexpired row, exchanges the
 *     code for an ID token, verifies the token's signature (provider JWKS),
 *     issuer, audience, expiry and nonce, then signs in / signs up / links.
 *
 * Linking rules (protect existing accounts):
 *  - A known Google/Apple identity signs into its user.
 *  - A new identity whose verified email belongs to an account WITH a
 *    password is not auto-linked: the person must sign in with the password
 *    and connect it from Settings. (Emails aren't verified at sign-up, so
 *    auto-linking would let someone pre-register a victim's address.)
 *  - An account without a password (created through the other provider)
 *    with the same verified email is linked.
 *  - Otherwise a new account is created (subject to ALLOW_SIGNUPS).
 */

export type ProviderId = "google" | "apple";
export const PROVIDERS: ProviderId[] = ["google", "apple"];
const STATE_MINUTES = 10;
const cookieName = (p: ProviderId) => `totalio_oauth_${p}`;

/** Reads a variable, forgiving surrounding spaces/quotes and "\n" escapes (for keys pasted into Vercel). */
function env(name: string): string {
  const raw = (process.env[name] ?? "").trim();
  const m = /^(["'])([\s\S]*)\1$/.exec(raw);
  return (m ? m[2] : raw).replace(/\\n/g, "\n");
}

interface Provider {
  id: ProviderId;
  label: string;
  authUrl: string;
  tokenUrl: string;
  jwksUrl: string;
  issuers: string[];
  clientId: string;
  scope: string;
  /** Apple returns the result as a cross-site form POST */
  formPost: boolean;
  pkce: boolean;
  clientSecret: () => Promise<string>;
}

export function getProvider(id: string): Provider | null {
  if (id === "google") {
    const clientId = env("GOOGLE_CLIENT_ID");
    const secret = env("GOOGLE_CLIENT_SECRET");
    if (!clientId || !secret) return null;
    return {
      id,
      label: "Google",
      // Endpoint overrides exist only for automated tests with a mock provider.
      authUrl: env("OAUTH_GOOGLE_AUTH_URL") || "https://accounts.google.com/o/oauth2/v2/auth",
      tokenUrl: env("OAUTH_GOOGLE_TOKEN_URL") || "https://oauth2.googleapis.com/token",
      jwksUrl: env("OAUTH_GOOGLE_JWKS_URL") || "https://www.googleapis.com/oauth2/v3/certs",
      issuers: env("OAUTH_GOOGLE_ISSUER") ? [env("OAUTH_GOOGLE_ISSUER")] : ["https://accounts.google.com", "accounts.google.com"],
      clientId,
      scope: "openid email profile",
      formPost: false,
      pkce: true,
      clientSecret: async () => secret,
    };
  }
  if (id === "apple") {
    const clientId = env("APPLE_CLIENT_ID");
    const teamId = env("APPLE_TEAM_ID");
    const keyId = env("APPLE_KEY_ID");
    const privateKey = env("APPLE_PRIVATE_KEY");
    if (!clientId || !teamId || !keyId || !privateKey) return null;
    const issuer = env("OAUTH_APPLE_ISSUER") || "https://appleid.apple.com";
    return {
      id,
      label: "Apple",
      authUrl: env("OAUTH_APPLE_AUTH_URL") || "https://appleid.apple.com/auth/authorize",
      tokenUrl: env("OAUTH_APPLE_TOKEN_URL") || "https://appleid.apple.com/auth/token",
      jwksUrl: env("OAUTH_APPLE_JWKS_URL") || "https://appleid.apple.com/auth/keys",
      issuers: [issuer],
      clientId,
      scope: "name email",
      formPost: true,
      pkce: false,
      // Apple's client secret is a short-lived JWT signed with your .p8 key.
      clientSecret: async () => {
        const key = await importPKCS8(privateKey, "ES256");
        const now = Math.floor(Date.now() / 1000);
        return new SignJWT({})
          .setProtectedHeader({ alg: "ES256", kid: keyId })
          .setIssuer(teamId)
          .setIssuedAt(now)
          .setExpirationTime(now + 300)
          .setAudience(issuer)
          .setSubject(clientId)
          .sign(key);
      },
    };
  }
  return null;
}

export function enabledProviders(): ProviderId[] {
  return PROVIDERS.filter((p) => getProvider(p));
}

const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();
const jwks = (url: string) => {
  let set = jwksCache.get(url);
  if (!set) jwksCache.set(url, (set = createRemoteJWKSet(new URL(url))));
  return set;
};

/** Public base URL (the redirect URI registered with the provider must match it exactly). */
export async function baseUrl(req: Request): Promise<string> {
  const explicit = env("NEXT_PUBLIC_SITE_URL").replace(/\/+$/, "");
  if (explicit) return explicit;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? new URL(req.url).protocol.replace(":", "");
  return host ? `${proto}://${host}` : new URL(req.url).origin;
}

export async function callbackUrl(req: Request, p: ProviderId) {
  return `${await baseUrl(req)}/api/auth/oauth/${p}/callback`;
}

/** Only same-site paths: "/settings", never "//evil.com" or "https://…". */
export function safeNext(next: string | null | undefined, fallback = "/dashboard"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\") || /[\r\n]/.test(next)) return fallback;
  return next.slice(0, 300);
}

const b64url = (buf: Buffer) => buf.toString("base64url");

function redirect(to: string, status = 303) {
  return new Response(null, { status, headers: { Location: to, "Cache-Control": "no-store" } });
}

/* ------------------------------------------------------------------ */
/* Step 1: start                                                        */
/* ------------------------------------------------------------------ */

export async function startOAuth(req: Request, id: string): Promise<Response> {
  const url = new URL(req.url);
  const mode = url.searchParams.get("mode") === "link" ? "link" : "login";
  const next = safeNext(url.searchParams.get("next"), mode === "link" ? "/settings#account" : "/dashboard");
  const fail = (code: string) => redirect(mode === "link" ? `/settings?oauth_error=${code}#account` : `/login?error=${code}`);

  const p = getProvider(id);
  if (!p) return fail("oauth_unavailable");
  if (mode === "login" && (await getSignInPause()).paused) return fail("oauth_paused");

  let userId: string | null = null;
  if (mode === "link") {
    const me = await getCurrentUser();
    if (!me) return redirect("/login?reason=expired");
    if (me.isDemo || me.viaAdmin) return fail("oauth_not_here");
    userId = me.id;
  }

  const state = b64url(randomBytes(32));
  const nonce = b64url(randomBytes(32));
  const verifier = p.pkce ? b64url(randomBytes(48)) : null;
  await prisma.oAuthState.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  await prisma.oAuthState.create({
    data: { id: state, provider: p.id, nonce, verifier, next, mode, userId, expiresAt: new Date(Date.now() + STATE_MINUTES * 60_000) },
  });

  const params = new URLSearchParams({
    response_type: "code",
    client_id: p.clientId,
    redirect_uri: await callbackUrl(req, p.id),
    scope: p.scope,
    state,
    nonce,
  });
  if (verifier) {
    params.set("code_challenge", b64url(createHash("sha256").update(verifier).digest()));
    params.set("code_challenge_method", "S256");
  }
  if (p.id === "google") params.set("prompt", "select_account");
  if (p.formPost) params.set("response_mode", "form_post");

  (await cookies()).set(cookieName(p.id), state, {
    httpOnly: true,
    // Apple posts back cross-site, which only carries SameSite=None cookies.
    secure: p.formPost || process.env.NODE_ENV === "production",
    sameSite: p.formPost ? "none" : "lax",
    path: `/api/auth/oauth/${p.id}`,
    maxAge: STATE_MINUTES * 60,
  });
  return redirect(`${p.authUrl}?${params}`, 302);
}

/* ------------------------------------------------------------------ */
/* Step 2: callback                                                     */
/* ------------------------------------------------------------------ */

interface Profile {
  sub: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
}

const LOGIN_ERRORS = new Set([
  "oauth_unavailable",
  "oauth_cancelled",
  "oauth_expired",
  "oauth_failed",
  "oauth_account_exists",
  "oauth_no_email",
  "oauth_suspended",
  "oauth_signups_closed",
  "oauth_linked_elsewhere",
  "oauth_not_here",
  "oauth_paused",
]);

class OAuthError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

function sameString(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function handleCallback(req: Request, id: string): Promise<Response> {
  const p = getProvider(id);
  let params: URLSearchParams;
  if (req.method === "POST") {
    const form = await req.formData().catch(() => null);
    params = new URLSearchParams();
    form?.forEach((v, k) => typeof v === "string" && params.set(k, v));
  } else {
    params = new URL(req.url).searchParams;
  }

  const jar = await cookies();
  const cookieState = p ? jar.get(cookieName(p.id))?.value : undefined;
  if (p) jar.delete({ name: cookieName(p.id), path: `/api/auth/oauth/${p.id}` });

  const state = params.get("state") ?? "";
  const row = state ? await prisma.oAuthState.findUnique({ where: { id: state } }) : null;
  if (row) await prisma.oAuthState.delete({ where: { id: row.id } }).catch(() => {});
  const mode = row?.mode === "link" ? "link" : "login";
  const back = (code: string) =>
    redirect(mode === "link" ? `/settings?oauth_error=${code}#account` : `/login?error=${LOGIN_ERRORS.has(code) ? code : "oauth_failed"}`);

  try {
    if (!p) throw new OAuthError("oauth_unavailable");
    if (params.get("error")) throw new OAuthError(params.get("error") === "access_denied" || params.get("error") === "user_cancelled_authorize" ? "oauth_cancelled" : "oauth_failed");
    // The provider's state must match this browser's cookie AND an unexpired server-side row.
    if (!row || row.provider !== p.id || !cookieState || !sameString(cookieState, state) || row.expiresAt.getTime() < Date.now()) {
      throw new OAuthError("oauth_expired");
    }
    const code = params.get("code");
    if (!code) throw new OAuthError("oauth_failed");

    const profile = await exchangeAndVerify(req, p, code, row.nonce, row.verifier);
    // Apple sends the person's name only the first time, alongside the code.
    if (p.id === "apple" && !profile.name) {
      try {
        const u = JSON.parse(params.get("user") ?? "null") as { name?: { firstName?: string; lastName?: string } } | null;
        const n = [u?.name?.firstName, u?.name?.lastName].filter(Boolean).join(" ").trim();
        if (n) profile.name = n;
      } catch {
        /* ignore */
      }
    }

    if (mode === "link") {
      await linkIdentity(row.userId, p.id, profile);
      return redirect(`${safeNext(row.next, "/settings#account").split("#")[0]}?linked=${p.id}#account`);
    }
    if ((await getSignInPause()).paused) throw new OAuthError("oauth_paused");
    let created = false;
    const userId = await signInWithIdentity(p.id, profile, () => (created = true));
    await startSession(userId, { method: p.id === "apple" ? "apple" : "google" });
    // A new account: the next page reports the sign-up conversion (see src/lib/tracking.ts).
    if (created) jar.set(SIGNUP_COOKIE, p.id, { path: "/", maxAge: 600, sameSite: "lax", secure: process.env.NODE_ENV === "production" });
    return redirect(safeNext(row.next));
  } catch (e) {
    if (e instanceof OAuthError) return back(e.code);
    if (e instanceof HttpError && e.status === 403) return back("oauth_signups_closed");
    console.error("OAuth callback failed:", e);
    return back("oauth_failed");
  }
}

async function exchangeAndVerify(req: Request, p: Provider, code: string, nonce: string, verifier: string | null): Promise<Profile> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: await callbackUrl(req, p.id),
    client_id: p.clientId,
    client_secret: await p.clientSecret(),
  });
  if (verifier) body.set("code_verifier", verifier);
  const res = await fetch(p.tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body,
    cache: "no-store",
  });
  const json = (await res.json().catch(() => null)) as { id_token?: string; error?: string } | null;
  if (!res.ok || !json?.id_token) {
    console.error(`OAuth token exchange with ${p.label} failed:`, res.status, json?.error);
    throw new OAuthError("oauth_failed");
  }
  let claims: JWTPayload & { email?: string; email_verified?: boolean | string; name?: string; nonce?: string };
  try {
    ({ payload: claims } = await jwtVerify(json.id_token, jwks(p.jwksUrl), { issuer: p.issuers, audience: p.clientId, clockTolerance: 60 }));
  } catch (e) {
    console.error(`OAuth ID token from ${p.label} rejected:`, (e as Error).message);
    throw new OAuthError("oauth_failed");
  }
  if (!claims.sub || !claims.nonce || !sameString(String(claims.nonce), nonce)) throw new OAuthError("oauth_failed");
  return toProfile(claims);
}

type IdClaims = JWTPayload & { email?: string; email_verified?: boolean | string; name?: string; nonce?: string };

function toProfile(claims: IdClaims): Profile {
  const email = typeof claims.email === "string" ? claims.email.trim().toLowerCase() : null;
  return {
    sub: String(claims.sub),
    email,
    emailVerified: claims.email_verified === true || claims.email_verified === "true",
    name: typeof claims.name === "string" ? claims.name.trim().slice(0, 60) : null,
  };
}

/* ------------------------------------------------------------------ */
/* Mobile app: native "Continue with Google / Apple"                    */
/* ------------------------------------------------------------------ */
/*
 * The iOS/Android app signs in with the platform's own Google / Apple sheet,
 * which hands it an ID token. The app sends that token here; it is verified
 * exactly like the website's (provider JWKS, issuer, audience, expiry, nonce)
 * and then the same linking rules apply (signInWithIdentity / linkIdentity).
 *
 *  1. GET  /api/auth/oauth/{provider}/native   → { state, nonce }  (a 10-minute OAuthState row)
 *  2. POST /api/auth/oauth/{provider}/native   { state, idToken, name?, mode? } → session token
 *
 * Audiences: the website's client ID plus the app's own client IDs
 * (GOOGLE_IOS_CLIENT_ID, GOOGLE_ANDROID_CLIENT_ID; APPLE_BUNDLE_ID for Apple).
 */

/** Messages for the app (the website shows the same ones on /login). */
export const OAUTH_MESSAGES: Record<string, string> = {
  oauth_unavailable: "That sign-in option isn't set up yet.",
  oauth_cancelled: "Sign-in was cancelled.",
  oauth_expired: "That sign-in expired. Please try again.",
  oauth_failed: "We couldn't complete the sign-in. Please try again.",
  oauth_account_exists:
    "An account with this email already exists. Sign in with your password, then connect Google or Apple in Settings → Account.",
  oauth_no_email: "Your account didn't share a verified email address, so we couldn't sign you in.",
  oauth_suspended: "This account has been suspended. Contact the site administrator.",
  oauth_signups_closed: "New sign-ups are closed on this site.",
  oauth_linked_elsewhere: "That account is already connected to a different Totalio account.",
  oauth_not_here: "That isn't available here.",
  oauth_paused: "Sign-ins are paused right now. Please try again later.",
};

/** Client IDs a native ID token may be issued to. */
function nativeAudiences(id: ProviderId): string[] {
  const list =
    id === "google"
      ? [env("GOOGLE_CLIENT_ID"), env("GOOGLE_IOS_CLIENT_ID"), env("GOOGLE_ANDROID_CLIENT_ID")]
      : [env("APPLE_BUNDLE_ID"), env("APPLE_CLIENT_ID")];
  return [...new Set(list.filter(Boolean))];
}

/** Native sign-in needs the provider's ID-token settings only (no client secret). */
function nativeProvider(id: string) {
  if (id !== "google" && id !== "apple") return null;
  const audiences = nativeAudiences(id);
  // Google needs the web client ID (the app's token is issued to it); Apple needs the app's bundle ID.
  if (id === "google" ? !env("GOOGLE_CLIENT_ID") : !env("APPLE_BUNDLE_ID")) return null;
  return id === "google"
    ? {
        id: "google" as const,
        audiences,
        jwksUrl: env("OAUTH_GOOGLE_JWKS_URL") || "https://www.googleapis.com/oauth2/v3/certs",
        issuers: env("OAUTH_GOOGLE_ISSUER") ? [env("OAUTH_GOOGLE_ISSUER")] : ["https://accounts.google.com", "accounts.google.com"],
      }
    : { id: "apple" as const, audiences, jwksUrl: "https://appleid.apple.com/auth/keys", issuers: ["https://appleid.apple.com"] };
}

/** Which providers the app can offer (for the sign-in screen). */
export function nativeProviders(): ProviderId[] {
  return PROVIDERS.filter((p) => nativeProvider(p));
}

export class NativeOAuthError extends HttpError {
  constructor(code: string) {
    super(code === "oauth_suspended" || code === "oauth_signups_closed" || code === "oauth_paused" ? 403 : 400, OAUTH_MESSAGES[code] ?? OAUTH_MESSAGES.oauth_failed, { code });
  }
}

/** Step 1: a one-time state + nonce for the app's sign-in sheet. */
export async function startNativeOAuth(id: string): Promise<{ state: string; nonce: string }> {
  const p = nativeProvider(id);
  if (!p) throw new NativeOAuthError("oauth_unavailable");
  const state = b64url(randomBytes(32));
  const nonce = b64url(randomBytes(32));
  await prisma.oAuthState.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  await prisma.oAuthState.create({
    data: { id: state, provider: p.id, nonce, verifier: null, next: "/dashboard", mode: "native", expiresAt: new Date(Date.now() + STATE_MINUTES * 60_000) },
  });
  return { state, nonce };
}

const nativeInput = (input: unknown) => {
  const b = (input ?? {}) as Record<string, unknown>;
  const str = (v: unknown, max: number) => (typeof v === "string" && v.length <= max ? v : "");
  return { state: str(b.state, 200), idToken: str(b.idToken, 8000), name: str(b.name, 120).trim().slice(0, 60), mode: b.mode === "link" ? "link" : "login" };
};

/**
 * Step 2: verify the app's ID token and sign in (or connect it to the signed-in account when mode is "link").
 * Returns the user id to start a session for (null after linking).
 */
export async function finishNativeOAuth(id: string, input: unknown): Promise<{ userId: string | null; provider: ProviderId }> {
  const p = nativeProvider(id);
  if (!p) throw new NativeOAuthError("oauth_unavailable");
  const { state, idToken, name, mode } = nativeInput(input);
  const row = state ? await prisma.oAuthState.findUnique({ where: { id: state } }) : null;
  if (row) await prisma.oAuthState.delete({ where: { id: row.id } }).catch(() => {});
  if (!row || row.provider !== p.id || row.mode !== "native" || row.expiresAt.getTime() < Date.now()) throw new NativeOAuthError("oauth_expired");
  if (!idToken) throw new NativeOAuthError("oauth_failed");

  let claims: IdClaims;
  try {
    ({ payload: claims } = await jwtVerify(idToken, jwks(p.jwksUrl), { issuer: p.issuers, audience: p.audiences, clockTolerance: 60 }));
  } catch (e) {
    console.error(`Native ${p.id} ID token rejected:`, (e as Error).message);
    throw new NativeOAuthError("oauth_failed");
  }
  if (!claims.sub) throw new NativeOAuthError("oauth_failed");
  // The nonce ties the token to this sign-in (Apple may carry its SHA-256). Apple always gets ours.
  // Google's native SDKs can't be given one: Android sends none, and the iOS SDK (GoogleSignIn 7+)
  // puts in a random nonce of its own. A Google token without OUR nonce must then have been issued
  // in the last 10 minutes (on top of the signature, issuer, audience and expiry checks above).
  const n = claims.nonce ? String(claims.nonce) : "";
  const oursNonce = !!n && (sameString(n, row.nonce) || sameString(n, createHash("sha256").update(row.nonce).digest("hex")));
  if (!oursNonce) {
    const fresh = !!claims.iat && Date.now() / 1000 - claims.iat <= STATE_MINUTES * 60;
    if (p.id === "apple" || !fresh) {
      console.error(`Native ${p.id} ID token refused: ${n ? "nonce doesn't match" : "no nonce"}${p.id === "google" ? `, issued ${claims.iat ? Math.round(Date.now() / 1000 - claims.iat) : "?"} s ago` : ""}`);
      throw new NativeOAuthError("oauth_failed");
    }
  }
  const profile = toProfile(claims);
  if (!profile.name && name) profile.name = name; // Apple gives the name to the app only, the first time

  if (mode === "link") {
    const me = await requireUser();
    if (me.isDemo || me.viaAdmin) throw new NativeOAuthError("oauth_not_here");
    try {
      await linkIdentity(me.id, p.id, profile);
    } catch (e) {
      if (e instanceof OAuthError) throw new NativeOAuthError(e.code);
      throw e;
    }
    return { userId: null, provider: p.id };
  }
  if ((await getSignInPause()).paused) throw new NativeOAuthError("oauth_paused");
  try {
    return { userId: await signInWithIdentity(p.id, profile), provider: p.id };
  } catch (e) {
    if (e instanceof OAuthError) throw new NativeOAuthError(e.code);
    if (e instanceof HttpError && e.status === 403) throw new NativeOAuthError("oauth_signups_closed");
    throw e;
  }
}

/** Returns the user to sign in, creating or linking as described at the top. */
async function signInWithIdentity(provider: ProviderId, profile: Profile, onCreated?: () => void): Promise<string> {
  const known = await prisma.oAuthAccount.findUnique({
    where: { provider_providerAccountId: { provider, providerAccountId: profile.sub } },
    include: { user: { select: { id: true, suspended: true } } },
  });
  const label = provider === "google" ? "Google" : "Apple";
  if (known) {
    if (known.user.suspended) throw new OAuthError("oauth_suspended");
    await audit({ userId: known.user.id, actor: "user", action: "auth.login", summary: `Signed in with ${label}` });
    return known.user.id;
  }
  if (!profile.email || !profile.emailVerified) throw new OAuthError("oauth_no_email");

  const existing = await prisma.user.findUnique({ where: { email: profile.email } });
  if (existing) {
    if (existing.suspended) throw new OAuthError("oauth_suspended");
    if (existing.passwordHash || existing.isDemo) throw new OAuthError("oauth_account_exists");
    await prisma.oAuthAccount.create({ data: { userId: existing.id, provider, providerAccountId: profile.sub, email: profile.email } });
    await audit({ userId: existing.id, actor: "user", action: "auth.login", summary: `Connected ${label} (${profile.email}) and signed in with it` });
    return existing.id;
  }

  // Apple's "Hide My Email" address starts with random letters: not a name to show.
  const relay = profile.email.endsWith("@privaterelay.appleid.com");
  const name = profile.name || (relay ? "" : profile.email.split("@")[0].slice(0, 60)) || "Totalio user";
  const { user } = await prisma.$transaction(async (tx) => {
    const created = await createUserTx(tx, { email: profile.email!, name, passwordHash: null });
    await tx.oAuthAccount.create({ data: { userId: created.user.id, provider, providerAccountId: profile.sub, email: profile.email } });
    return created;
  });
  await audit({ userId: user.id, actor: "user", action: "auth.signup", summary: `Created the account with ${label} (${profile.email})` });
  onCreated?.();
  return user.id;
}

/** Connects a Google/Apple identity to the user who started the flow from Settings. */
async function linkIdentity(userId: string | null, provider: ProviderId, profile: Profile) {
  if (!userId) throw new OAuthError("oauth_expired");
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, suspended: true } });
  if (!user || user.suspended) throw new OAuthError("oauth_expired");
  const known = await prisma.oAuthAccount.findUnique({
    where: { provider_providerAccountId: { provider, providerAccountId: profile.sub } },
  });
  if (known) {
    if (known.userId !== userId) throw new OAuthError("oauth_linked_elsewhere");
    return;
  }
  // One identity per provider per user: replace an older one if present.
  await prisma.$transaction([
    prisma.oAuthAccount.deleteMany({ where: { userId, provider } }),
    prisma.oAuthAccount.create({ data: { userId, provider, providerAccountId: profile.sub, email: profile.email } }),
  ]);
  await audit({ userId, action: "account.connect", summary: `Connected ${provider === "google" ? "Google" : "Apple"} sign-in${profile.email ? ` (${profile.email})` : ""}` });
}

/* ------------------------------------------------------------------ */
/* Settings                                                             */
/* ------------------------------------------------------------------ */

export interface SignInMethods {
  hasPassword: boolean;
  linked: { provider: ProviderId; email: string | null; createdAt: string }[];
  available: ProviderId[];
}

export async function signInMethods(user: SessionUser): Promise<SignInMethods> {
  const [row, linked] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { passwordHash: true } }),
    prisma.oAuthAccount.findMany({ where: { userId: user.id }, orderBy: { createdAt: "asc" } }),
  ]);
  return {
    hasPassword: !!row.passwordHash,
    linked: linked.map((l) => ({ provider: l.provider as ProviderId, email: l.email, createdAt: l.createdAt.toISOString() })),
    available: enabledProviders(),
  };
}

/** Disconnects a provider, but never the last way to sign in. */
export async function unlinkProvider(user: SessionUser, provider: string) {
  if (!PROVIDERS.includes(provider as ProviderId)) throw new HttpError(404, "Unknown sign-in method.");
  const m = await signInMethods(user);
  if (!m.linked.some((l) => l.provider === provider)) throw new HttpError(404, "That sign-in method isn't connected.");
  if (!m.hasPassword && m.linked.length <= 1) {
    throw new HttpError(409, "Set a password first, so you can still sign in after disconnecting.");
  }
  await prisma.oAuthAccount.deleteMany({ where: { userId: user.id, provider } });
  await audit({ userId: user.id, action: "account.disconnect", summary: `Disconnected ${provider === "google" ? "Google" : "Apple"} sign-in` });
  return signInMethods(user);
}
