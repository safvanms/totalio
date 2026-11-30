import { json, readJson, route } from "@/lib/server/http";
import { resetPassword } from "@/lib/server/password-reset";

export const dynamic = "force-dynamic";

/** Sets the new password from an emailed link and signs this browser in. */
export const POST = route(async (req) => {
  await resetPassword(await readJson(req));
  return json({ ok: true });
});
