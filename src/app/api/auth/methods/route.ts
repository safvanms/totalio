import { json } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { signInMethods } from "@/lib/server/oauth";

export const dynamic = "force-dynamic";

/** Password + connected Google/Apple for Settings → Account. */
export const GET = authedRoute(async (_req, _ctx, user) => json(await signInMethods(user)));
