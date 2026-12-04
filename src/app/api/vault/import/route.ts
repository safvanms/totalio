import { json, readJson } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { importSealed } from "@/lib/server/vault";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Import into an encrypted account: rows arrive already sealed by the owner's browser. */
export const POST = authedRoute(async (req, _ctx, user) => json(await importSealed(user, await readJson(req))));
