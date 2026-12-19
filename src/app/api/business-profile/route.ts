import { json, readJson } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { assertBusiness } from "@/lib/server/parties";
import { getBusinessProfile, saveBusinessProfile } from "@/lib/server/business-profile";

export const dynamic = "force-dynamic";

/** Credit Book company details (Business): shop name, biller, phone. */
export const GET = authedRoute(async (_req, _ctx, user) => {
  await assertBusiness(user);
  return json(await getBusinessProfile(user.id));
});

export const PUT = authedRoute(async (req, _ctx, user) => {
  await assertBusiness(user);
  return json(await saveBusinessProfile(user.id, await readJson(req)));
});
