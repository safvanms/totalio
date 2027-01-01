import { json } from "@/lib/server/http";
import { adminRoute } from "@/lib/server/admin-auth";
import { usageDays } from "@/lib/server/db-usage";

export const dynamic = "force-dynamic";

/** /admin › Site: database calls per day and per feature, the last 7 days (lib/server/db-usage.ts). */
export const GET = adminRoute(async () => json({ days: await usageDays(7) }, { headers: { "Cache-Control": "no-store" } }));
