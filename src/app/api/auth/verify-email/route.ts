import { json, readJson, route } from "@/lib/server/http";
import { requireUser, startSession, withToken } from "@/lib/server/auth";
import { completePendingSignup, verifyEmailCode } from "@/lib/server/verify-email";
import { assertSignInsOpen } from "@/lib/server/site-controls";

export const dynamic = "force-dynamic";

/**
 * { email, code } → finishes a pending sign-up: creates the account and signs it in.
 * { code }        → confirms the email of the signed-in account (accounts created before sign-ups were held as pending).
 */
export const POST = route(async (req) => {
  const body = (await readJson(req)) as { email?: unknown } | null;
  if (body && typeof body === "object" && body.email) {
    await assertSignInsOpen(); // before the account is created, so the code can still be used later
    const userId = await completePendingSignup(body);
    const token = await startSession(userId, { method: "signup" });
    return json(withToken({ ok: true }, token));
  }
  const user = await requireUser();
  await verifyEmailCode(user.id, body);
  return json({ ok: true });
});
