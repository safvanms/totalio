import { json, route } from "@/lib/server/http";
import { startSession, withToken } from "@/lib/server/auth";
import { signInMethods, finishNativeOAuth, startNativeOAuth } from "@/lib/server/oauth";
import { getCurrentUser } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ provider: string }> };

/** Mobile app: a one-time state + nonce before opening the native Google / Apple sheet. */
export const GET = route<Ctx>(async (_req, { params }) => json(await startNativeOAuth((await params).provider)));

/** Mobile app: verifies the native ID token, then signs in ({ token, user }) or, with mode "link", connects it ({ methods }). */
export const POST = route<Ctx>(async (req, { params }) => {
  const body = await req.json().catch(() => null);
  const { userId, provider } = await finishNativeOAuth((await params).provider, body);
  if (!userId) {
    const me = await getCurrentUser();
    return json({ linked: provider, methods: me ? await signInMethods(me) : null });
  }
  const token = await startSession(userId, { method: provider });
  return json(withToken({ ok: true }, token));
});
