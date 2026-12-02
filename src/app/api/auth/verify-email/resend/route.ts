import { json } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { sendVerificationCode } from "@/lib/server/verify-email";

export const dynamic = "force-dynamic";

/** Emails a new code. { auto: true } (page opened) only sends when there's no usable code yet. */
export const POST = authedRoute(async (req, _ctx, user) => {
  const body = (await req.json().catch(() => null)) as { auto?: boolean } | null;
  return json(await sendVerificationCode(user.id, { onlyIfNone: !!body?.auto }));
});
