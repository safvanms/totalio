import { json } from "@/lib/server/http";
import { adminRoute } from "@/lib/server/admin-auth";
import { getInsights } from "@/lib/server/admin-stats";

export const dynamic = "force-dynamic";

/** Usage charts for /admin/insights: counts and dates only, never entry contents. */
export const GET = adminRoute(async (req) => {
  const q = new URL(req.url).searchParams;
  return json(await getInsights({ days: Number(q.get("days")) || 30, from: q.get("from"), to: q.get("to") }));
});
