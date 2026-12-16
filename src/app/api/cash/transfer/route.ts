import { json, readJson } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { createTransfer } from "@/lib/server/cash";

export const dynamic = "force-dynamic";

/** Move money from one account to another (contra entry). Returns both halves. */
export const POST = authedRoute(async (req, _ctx, user) => json(await createTransfer(user.id, await readJson(req)), { status: 201 }));
