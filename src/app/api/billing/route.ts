import { json } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { getBilling, listPayments } from "@/lib/server/billing";

export const dynamic = "force-dynamic";

/** Plan status and paid history (available even when the plan has ended). */
export const GET = authedRoute(async (_req, _ctx, user) =>
  json({ billing: await getBilling(user), payments: user.isDemo ? [] : await listPayments(user.id) }),
);
