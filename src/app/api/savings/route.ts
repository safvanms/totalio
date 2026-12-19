import { json, readJson } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { createSaving, listSavings } from "@/lib/server/savings";

export const dynamic = "force-dynamic";

export const GET = authedRoute(async (_req, _ctx, user) => json(await listSavings(user.id)));

export const POST = authedRoute(async (req, _ctx, user) => json(await createSaving(user.id, await readJson(req)), { status: 201 }));
