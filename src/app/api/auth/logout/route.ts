import { json, route } from "@/lib/server/http";
import { endSession, getCurrentUser } from "@/lib/server/auth";
import { audit } from "@/lib/server/audit";

export const dynamic = "force-dynamic";

export const POST = route(async () => {
  const user = await getCurrentUser();
  if (user && !user.isDemo) {
    await audit({ userId: user.id, action: "auth.logout", summary: user.viaAdmin ? "Admin closed the account view" : "Signed out" });
  }
  await endSession();
  return json({ ok: true });
});
