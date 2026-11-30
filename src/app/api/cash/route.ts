import { json, readJson } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { createCash, listCash } from "@/lib/server/cash";

export const dynamic = "force-dynamic";

export const GET = authedRoute(async (_req, _ctx, user) => json(await listCash(user.id)));

export const POST = authedRoute(async (req, _ctx, user) => json(await createCash(user.id, await readJson(req)), { status: 201 }));
