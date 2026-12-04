import { z } from "zod";
import { json, readJson } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { createVault, resetVault, rewrapVault, vaultStatus } from "@/lib/server/vault";

export const dynamic = "force-dynamic";

/** Encryption status and the locked key copies (useless without the passphrase or recovery key). */
export const GET = authedRoute(async (_req, _ctx, user) => json(await vaultStatus(user)));

const body = z.object({ action: z.enum(["create", "rewrap", "reset"]) }).passthrough();

export const POST = authedRoute(async (req, _ctx, user) => {
  const { action, ...rest } = body.parse(await readJson(req));
  if (action === "create") return json(await createVault(user, rest), { status: 201 });
  if (action === "rewrap") return json(await rewrapVault(user, rest));
  return json(await resetVault(user, rest));
});
