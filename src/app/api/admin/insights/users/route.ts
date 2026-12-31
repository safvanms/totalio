import { json } from "@/lib/server/http";
import { adminRoute } from "@/lib/server/admin-auth";
import { countInsightUsers } from "@/lib/server/admin-stats";

export const dynamic = "force-dynamic";

/** Total users and new users in the chosen range (the Insights refresh button): 2 count queries. */
export const GET = adminRoute(async (req) => {
  const q = new URL(req.url).searchParams;
  return json(await countInsightUsers({ days: Number(q.get("days")) || 30, from: q.get("from"), to: q.get("to") }));
});
