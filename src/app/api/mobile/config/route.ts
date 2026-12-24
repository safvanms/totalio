import { json, route } from "@/lib/server/http";
import { getCurrentUser } from "@/lib/server/auth";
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
export const GET = route(async () => {
  const signedIn = !!(await getCurrentUser().catch(() => null));
  const [pause, notices, logo, e] = await Promise.all([getSignInPause(), liveNotices(signedIn), logoVersion(), getEmergency()]);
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
