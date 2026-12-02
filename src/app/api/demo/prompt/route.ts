import { json } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { prisma } from "@/lib/server/db";

export const dynamic = "force-dynamic";

/** Marks the one-time "Take a demo" welcome prompt as seen, so it never shows again on any device. */
export const POST = authedRoute(async (_req, _ctx, user) => {
  if (!user.viaAdmin && !user.isDemo) {
    await prisma.user.updateMany({ where: { id: user.id, demoPromptSeenAt: null }, data: { demoPromptSeenAt: new Date() } });
  }
  return json({ ok: true });
});
