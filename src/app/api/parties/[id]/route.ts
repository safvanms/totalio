import { json, readJson } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { assertBusiness, deleteParty, updateParty } from "@/lib/server/parties";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = authedRoute<Ctx>(async (req, { params }, user) => {
  await assertBusiness(user);
  return json(await updateParty(user.id, (await params).id, await readJson(req)));
});

export const DELETE = authedRoute<Ctx>(async (_req, { params }, user) => {
  await assertBusiness(user);
  await deleteParty(user.id, (await params).id);
  return json({ ok: true });
});
