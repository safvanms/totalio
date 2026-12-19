import { json, readJson } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { moveSaving } from "@/lib/server/savings";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Put money into the Savings, or take it out. */
export const POST = authedRoute<Ctx>(async (req, { params }, user) => json(await moveSaving(user.id, (await params).id, await readJson(req)), { status: 201 }));
