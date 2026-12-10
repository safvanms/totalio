import { json, readJson } from "@/lib/server/http";
import { adminRoute } from "@/lib/server/admin-auth";
import { deletedAccounts, removeDeletedAccounts } from "@/lib/server/admin-activity";

export const dynamic = "force-dynamic";

/** Accounts that were deleted, newest first (paged). */
export const GET = adminRoute(async (req) => {
  const q = new URL(req.url).searchParams;
  return json(await deletedAccounts({ page: q.get("page"), pageSize: q.get("pageSize") }));
});

/** Remove records from the list: { ids: string[] }. */
export const DELETE = adminRoute(async (req) => json(await removeDeletedAccounts(await readJson(req))));
