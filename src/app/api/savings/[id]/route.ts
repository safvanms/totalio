import { json, readJson } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { deleteSaving, updateSaving } from "@/lib/server/savings";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = authedRoute<Ctx>(async (req, { params }, user) => json(await updateSaving(user.id, (await params).id, await readJson(req))));

export const DELETE = authedRoute<Ctx>(async (_req, { params }, user) => {
  await deleteSaving(user.id, (await params).id);
  return json({ ok: true });
});
