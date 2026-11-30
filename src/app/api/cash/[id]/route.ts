import { json, readJson } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { deleteCash, updateCash } from "@/lib/server/cash";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = authedRoute<Ctx>(async (req, { params }, user) => json(await updateCash(user.id, (await params).id, await readJson(req))));

export const DELETE = authedRoute<Ctx>(async (_req, { params }, user) => {
  await deleteCash(user.id, (await params).id);
  return json({ ok: true });
});
