import { json, readJson, route } from "@/lib/server/http";
import { requestPasswordReset } from "@/lib/server/password-reset";

export const dynamic = "force-dynamic";

/** Always answers the same way, whether or not the email has an account. */
export const POST = route(async (req) => {
  await requestPasswordReset(req, await readJson(req));
  return json({ ok: true });
});
