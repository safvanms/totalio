import { json, readJson } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { verifyEmailCode } from "@/lib/server/verify-email";

export const dynamic = "force-dynamic";

/** { code: "123456" } → confirms the signed-in account's email address. */
export const POST = authedRoute(async (req, _ctx, user) => {
  await verifyEmailCode(user.id, await readJson(req));
  return json({ ok: true });
});
