import { json } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { createOrder } from "@/lib/server/billing";

export const dynamic = "force-dynamic";

/** Creates a Razorpay order for a plan ({ plan: "yearly" }, the default); the browser opens Checkout with it. */
export const POST = authedRoute(async (req, _ctx, user) => {
  const body = (await req.json().catch(() => null)) as { plan?: unknown } | null;
  return json(await createOrder(user, body?.plan));
});
