import { json } from "@/lib/server/http";
import { adminRoute } from "@/lib/server/admin-auth";
import { recentEntries } from "@/lib/server/admin-activity";

export const dynamic = "force-dynamic";

/** The 20 people who added an entry most recently, with that entry. */
export const GET = adminRoute(async () => json({ rows: await recentEntries(20) }));
