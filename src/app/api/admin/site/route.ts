import { z } from "zod";
import { json, readJson } from "@/lib/server/http";
import { adminRoute } from "@/lib/server/admin-auth";
import { festivalLogoInfo, getSignInPause, setSignInPause, signEveryoneOut, signedInNow } from "@/lib/server/site-controls";

export const dynamic = "force-dynamic";

/** /admin/site: the sign-in switch, who is signed in, and the festival logo. */
export const GET = adminRoute(async () => {
  const [signins, signedIn, logo] = await Promise.all([getSignInPause(), signedInNow(), festivalLogoInfo()]);
  return json({ signins, signedIn, logo });
});

/** { paused, message? }: pause or reopen sign-ins. */
export const PUT = adminRoute(async (req) => json(await setSignInPause(await readJson(req))));

/** { action: "sign-out-everyone" }: ends every session now. */
export const POST = adminRoute(async (req) => {
  z.object({ action: z.literal("sign-out-everyone") }).parse(await readJson(req));
  return json({ ended: await signEveryoneOut() });
});
