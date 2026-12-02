import { json, route } from "@/lib/server/http";
import { requireUser } from "@/lib/server/auth";
import { resendPendingSignup, sendVerificationCode } from "@/lib/server/verify-email";

export const dynamic = "force-dynamic";

/**
 * { email }          → a new code for a pending sign-up.
 * { auto?: boolean } → a new code for the signed-in unverified account ("auto": only if none is usable).
 */
export const POST = route(async (req) => {
  const body = (await req.json().catch(() => null)) as { email?: unknown; auto?: boolean } | null;
  if (body?.email) return json(await resendPendingSignup(body));
  const user = await requireUser();
  return json(await sendVerificationCode(user.id, { onlyIfNone: !!body?.auto }));
});
