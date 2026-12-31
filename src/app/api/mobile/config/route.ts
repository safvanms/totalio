import { json, route } from "@/lib/server/http";
import { cookies, headers } from "next/headers";
import { SESSION_COOKIE } from "@/lib/server/auth";
import { nativeProviders } from "@/lib/server/oauth";
import { emailAvailable } from "@/lib/server/email";
import { getEmergency, getSignInPause, liveNotices, logoVersion } from "@/lib/server/site-controls";
import { billingEnabled } from "@/lib/server/billing";
import { signupsAllowed } from "@/lib/server/accounts";

export const dynamic = "force-dynamic";

/**
 * What the mobile app needs before (and right after) sign-in: the same facts the
 * website's sign-in pages get on the server. Public, no personal data.
 *  - providers: Google / Apple buttons to show (native sign-in configured)
 *  - canReset: "Forgot password?" works (an email provider is set up)
 *  - minVersion: older app builds are asked to update (MOBILE_MIN_VERSION)
 *  - logoVersion: changes when the festival logo starts, changes or ends
 *  - emergency: emergency mode (the app shows only its message while it's on)
 */
/** The site-wide part, the same for everyone: read at most every 30 s per server instead of on every check. */
const CACHE_MS = 30_000;
type Shared = { pause: Awaited<ReturnType<typeof getSignInPause>>; notices: Awaited<ReturnType<typeof liveNotices>>; logo: string; e: Awaited<ReturnType<typeof getEmergency>> };
const cache = new Map<boolean, { at: number; value: Shared }>();

async function shared(signedIn: boolean): Promise<Shared> {
  const hit = cache.get(signedIn);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  const [pause, notices, logo, e] = await Promise.all([getSignInPause(), liveNotices(signedIn), logoVersion(), getEmergency()]);
  const value = { pause, notices, logo, e };
  cache.set(signedIn, { at: Date.now(), value });
  return value;
}

export const GET = route(async () => {
  // Signed in = the request carries a session (the app's token or the website's cookie). Only
  // which notices to show depends on it, so the session itself isn't looked up: no query.
  const signedIn = /^Bearer\s+\S/i.test((await headers()).get("authorization") ?? "") || !!(await cookies()).get(SESSION_COOKIE)?.value;
  const { pause, notices, logo, e } = await shared(signedIn);
  return json(
    {
      providers: nativeProviders(),
      canReset: emailAvailable(),
      signupsOpen: signupsAllowed(),
      billing: billingEnabled(),
      pause,
      notices,
      minVersion: process.env.MOBILE_MIN_VERSION?.trim() || null,
      logoVersion: logo,
      emergency: { on: e.on, title: e.title, message: e.message },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
});
