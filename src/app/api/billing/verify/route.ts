import { json, readJson } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { verifyCheckout } from "@/lib/server/billing";

export const dynamic = "force-dynamic";

/** Checkout's success callback: verifies the signature with Razorpay and unlocks the year. */
export const POST = authedRoute(async (req, _ctx, user) => json(await verifyCheckout(user, await readJson(req))));
