import { json } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { assertBusiness, deletePartyEntry } from "@/lib/server/parties";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Deletes an entry and what it added to an account (?keep=1 keeps that). Returns the person. */
export const DELETE = authedRoute<Ctx>(async (req, { params }, user) => {
  await assertBusiness(user);
  return json(await deletePartyEntry(user.id, (await params).id, new URL(req.url).searchParams.get("keep") !== "1"));
});
