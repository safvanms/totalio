import { json } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { createOrder } from "@/lib/server/billing";

export const dynamic = "force-dynamic";

/** Creates a Razorpay order for 1 year; the browser opens Checkout with it. */
export const POST = authedRoute(async (_req, _ctx, user) => json(await createOrder(user)));
