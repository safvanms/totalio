import { z } from "zod";
import { json, readJson } from "@/lib/server/http";
import { adminRoute } from "@/lib/server/admin-auth";
import { festivalLogoInfo, getEmergency, getSignInPause, setSignInPause, signEveryoneOut, signedInNow } from "@/lib/server/site-controls";
import { userGuideInfo } from "@/lib/server/user-guide";

export const dynamic = "force-dynamic";

/** /admin/site: emergency mode, the sign-in switch, who is signed in, the festival logo and the user guide. */
export const GET = adminRoute(async () => {
  const [emergency, signins, signedIn, logo, guide] = await Promise.all([getEmergency(), getSignInPause(), signedInNow(), festivalLogoInfo(), userGuideInfo()]);
  return json({ emergency, signins, signedIn, logo, guide });
});

/** { paused, message? }: pause or reopen sign-ins. */
export const PUT = adminRoute(async (req) => json(await setSignInPause(await readJson(req))));

/** { action: "sign-out-everyone" }: ends every session now. */
export const POST = adminRoute(async (req) => {
  z.object({ action: z.literal("sign-out-everyone") }).parse(await readJson(req));
  return json({ ended: await signEveryoneOut() });
});
