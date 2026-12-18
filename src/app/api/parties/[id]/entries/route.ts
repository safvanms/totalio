import { json, readJson } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { addPartyEntry, assertBusiness } from "@/lib/server/parties";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Add credit or a payment to a person's account; returns the person with all entries. */
export const POST = authedRoute<Ctx>(async (req, { params }, user) => {
  await assertBusiness(user);
  return json(await addPartyEntry(user.id, (await params).id, await readJson(req)), { status: 201 });
});
