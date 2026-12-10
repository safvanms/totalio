import { json, readJson } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { createBudget, listBudgets } from "@/lib/server/budgets";

export const dynamic = "force-dynamic";

export const GET = authedRoute(async (_req, _ctx, user) => json(await listBudgets(user.id)));

export const POST = authedRoute(async (req, _ctx, user) => json(await createBudget(user.id, await readJson(req)), { status: 201 }));
