import { json, readJson } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { deleteLoan, updateLoan } from "@/lib/server/loans";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = authedRoute<Ctx>(async (req, { params }, user) => json(await updateLoan(user.id, (await params).id, await readJson(req))));

export const DELETE = authedRoute<Ctx>(async (_req, { params }, user) => {
  await deleteLoan(user.id, (await params).id);
  return json({ ok: true });
});
