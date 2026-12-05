import { json } from "@/lib/server/http";
import { adminRoute } from "@/lib/server/admin-auth";
import { getInsights } from "@/lib/server/admin-stats";

export const dynamic = "force-dynamic";

/** Usage charts for /admin/insights: counts and dates only, never entry contents. */
export const GET = adminRoute(async (req) => json(await getInsights(Number(new URL(req.url).searchParams.get("days")) || 30)));
