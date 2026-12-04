import { json, readJson } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { decryptRows } from "@/lib/server/vault";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Moved to the General plan: swaps sealed rows for the readable values the owner's browser decrypted. */
export const POST = authedRoute(async (req, _ctx, user) => json(await decryptRows(user, await readJson(req))));
