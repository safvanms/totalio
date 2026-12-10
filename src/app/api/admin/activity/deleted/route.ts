import { json } from "@/lib/server/http";
import { adminRoute } from "@/lib/server/admin-auth";
import { deletedAccounts } from "@/lib/server/admin-activity";

export const dynamic = "force-dynamic";

/** Accounts that were deleted, newest first (paged). */
export const GET = adminRoute(async (req) => {
  const q = new URL(req.url).searchParams;
  return json(await deletedAccounts({ page: q.get("page"), pageSize: q.get("pageSize") }));
});
