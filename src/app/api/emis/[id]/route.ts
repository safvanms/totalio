import { json, readJson } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { deleteEmi, updateEmi } from "@/lib/server/emis";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = authedRoute<Ctx>(async (req, { params }, user) => json(await updateEmi(user.id, (await params).id, await readJson(req))));

export const DELETE = authedRoute<Ctx>(async (_req, { params }, user) => {
  await deleteEmi(user.id, (await params).id);
  return json({ ok: true });
});
