import { json } from "@/lib/server/http";
import { adminRoute } from "@/lib/server/admin-auth";
import { countUsers } from "@/lib/server/admin";

export const dynamic = "force-dynamic";

/** Total users only (for the refresh button on the admin Users page): no lists, no stats. */
export const GET = adminRoute(async () => json(await countUsers()));
