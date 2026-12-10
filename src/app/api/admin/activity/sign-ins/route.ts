import { json } from "@/lib/server/http";
import { adminRoute } from "@/lib/server/admin-auth";
import { recentSignIns } from "@/lib/server/admin-activity";

export const dynamic = "force-dynamic";

/** Latest sign-in of each user, newest first (paged). */
export const GET = adminRoute(async (req) => {
  const q = new URL(req.url).searchParams;
  return json(await recentSignIns({ page: q.get("page"), pageSize: q.get("pageSize") }));
});
