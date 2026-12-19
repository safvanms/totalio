import { json, readJson } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { importSavingsCategory } from "@/lib/server/savings";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Move the expenses of the old "Savings" category into this Savings (and delete the category). */
export const POST = authedRoute<Ctx>(async (req, { params }, user) => json(await importSavingsCategory(user.id, (await params).id, await readJson(req))));
