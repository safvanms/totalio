import { json, readJson } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { createEmi, listEmis } from "@/lib/server/emis";

export const dynamic = "force-dynamic";

export const GET = authedRoute(async (_req, _ctx, user) => json(await listEmis(user.id)));

export const POST = authedRoute(async (req, _ctx, user) => json(await createEmi(user.id, await readJson(req)), { status: 201 }));
