import { json } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { exportExpenses } from "@/lib/server/expenses";
import { audit } from "@/lib/server/audit";

export const dynamic = "force-dynamic";

/** Every row matching the current filters (no pagination), for exports. */
export const GET = authedRoute(async (req, _ctx, user) => {
  const params = Object.fromEntries(new URL(req.url).searchParams.entries());
  const rows = await exportExpenses(user.id, params);
  await audit({ userId: user.id, action: "data.export", summary: `Exported ${rows.length} expense${rows.length === 1 ? "" : "s"}`, details: { filters: params } });
  return json(rows);
});
