import { json, readJson } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { deleteBudget, updateBudget } from "@/lib/server/budgets";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = authedRoute<Ctx>(async (req, { params }, user) => json(await updateBudget(user.id, (await params).id, await readJson(req))));

export const DELETE = authedRoute<Ctx>(async (_req, { params }, user) => {
  await deleteBudget(user.id, (await params).id);
  return json({ ok: true });
});
