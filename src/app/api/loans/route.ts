import { json, readJson } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { createLoan, listLoans } from "@/lib/server/loans";

export const dynamic = "force-dynamic";

export const GET = authedRoute(async (_req, _ctx, user) => json(await listLoans(user.id)));

export const POST = authedRoute(async (req, _ctx, user) => json(await createLoan(user.id, await readJson(req)), { status: 201 }));
