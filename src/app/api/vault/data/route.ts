import { json } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { vaultData } from "@/lib/server/vault";

export const dynamic = "force-dynamic";

/** Every row of an encrypted account, still sealed: only the owner's browser can open it. */
export const GET = authedRoute(async (_req, _ctx, user) => json(await vaultData(user.id)));
