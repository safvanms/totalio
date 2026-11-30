import { json } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { startOAuth, unlinkProvider } from "@/lib/server/oauth";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ provider: string }> };

/** Starts "Continue with Google/Apple" (?mode=link connects it to the signed-in account). */
export async function GET(req: Request, { params }: Ctx) {
  return startOAuth(req, (await params).provider);
}

/** Disconnects the provider from the signed-in account. */
export const DELETE = authedRoute<Ctx>(async (_req, { params }, user) => json(await unlinkProvider(user, (await params).provider)));
