import { json, readJson } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { assertBusiness, createParty, listParties } from "@/lib/server/parties";

export const dynamic = "force-dynamic";

export const GET = authedRoute(async (_req, _ctx, user) => {
  await assertBusiness(user);
  return json(await listParties(user.id));
});

export const POST = authedRoute(async (req, _ctx, user) => {
  await assertBusiness(user);
  return json(await createParty(user.id, await readJson(req)), { status: 201 });
});
