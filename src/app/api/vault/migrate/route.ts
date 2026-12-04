import { json, readJson } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { migrateRows } from "@/lib/server/vault";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Swaps plain rows for the sealed copies the owner's browser made (first encryption after upgrading). */
export const POST = authedRoute(async (req, _ctx, user) => json(await migrateRows(user, await readJson(req))));
