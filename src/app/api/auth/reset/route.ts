import { json, readJson, route } from "@/lib/server/http";
import { checkResetToken, resetPassword } from "@/lib/server/password-reset";
import { withToken } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

/** Is a reset link still usable? (the mobile app asks before showing the form; the website checks on the server) */
export const GET = route(async (req) => json(await checkResetToken(new URL(req.url).searchParams.get("token") ?? undefined)));

/** Sets the new password from an emailed link and signs this browser (or the mobile app) in. */
export const POST = route(async (req) => {
  const token = await resetPassword(await readJson(req));
  return json(withToken({ ok: true }, token));
});
