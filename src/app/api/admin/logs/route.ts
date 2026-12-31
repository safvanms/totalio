import { NextResponse } from "next/server";
import { json } from "@/lib/server/http";
import { adminRoute } from "@/lib/server/admin-auth";
import { listSiteLogs, siteLogsCsvStream } from "@/lib/server/admin-audit";

export const dynamic = "force-dynamic";
// A large download is streamed in batches; give it time.
export const maxDuration = 60;

/** Complete logs: every account's activity in the latest 3 months. `?format=csv` downloads the chosen time frame. */
export const GET = adminRoute(async (req) => {
  const sp = Object.fromEntries(new URL(req.url).searchParams.entries());
  if (sp.format === "csv") {
    const name = `totalio-complete-logs-${(sp.since ?? sp.from ?? "").slice(0, 10) || "3-months"}-to-${(sp.until ?? sp.to ?? "").slice(0, 10) || new Date().toISOString().slice(0, 10)}.csv`;
    return new NextResponse(siteLogsCsvStream(sp), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${name.replace(/[^\w.-]/g, "")}"`,
        "Cache-Control": "no-store",
      },
    });
  }
  return json(await listSiteLogs(sp));
});
