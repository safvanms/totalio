import { json } from "@/lib/server/http";
import { authedRoute, withToken } from "@/lib/server/auth";
import { exitDemo, startDemo } from "@/lib/server/demo";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Start the demo: a temporary account with sample data (your data is untouched). */
export const POST = authedRoute(async (_req, _ctx, user) => {
  return json(withToken({ ok: true }, await startDemo(user)));
});

/** Leave the demo: deletes it and returns to your own account. */
export const DELETE = authedRoute(async (_req, _ctx, user) => json(await exitDemo(user)));
