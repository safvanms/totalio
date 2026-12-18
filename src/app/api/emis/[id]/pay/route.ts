import { json, readJson } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { payEmi, unpayEmi } from "@/lib/server/emis";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Mark one instalment paid (optionally adding its expense). */
export const POST = authedRoute<Ctx>(async (req, { params }, user) => json(await payEmi(user.id, (await params).id, await readJson(req))));

/** Undo: ?month=YYYY-MM[&expense=1 to remove its expense too] */
export const DELETE = authedRoute<Ctx>(async (req, { params }, user) => {
  const q = new URL(req.url).searchParams;
  return json(await unpayEmi(user.id, (await params).id, q.get("month") ?? "", q.get("expense") === "1"));
});
