import { json, readJson } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { changeBank } from "@/lib/server/cash";

export const dynamic = "force-dynamic";

/** Rename or delete a bank: changes every money entry, transfer and expense that uses it. */
export const POST = authedRoute(async (req, _ctx, user) => json(await changeBank(user.id, await readJson(req))));
