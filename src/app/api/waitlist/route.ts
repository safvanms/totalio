import { json, readJson, route } from "@/lib/server/http";
import { joinWaitlist } from "@/lib/server/waitlist";

export const dynamic = "force-dynamic";

/** Homepage: { email, platform: "android" | "ios" | "any" } joins the mobile-app waitlist. */
export const POST = route(async (req) => {
  await joinWaitlist(await readJson(req));
  return json({ ok: true });
});
