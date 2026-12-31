import { NextResponse } from "next/server";
import { json } from "@/lib/server/http";
import { adminRoute } from "@/lib/server/admin-auth";
import { listSiteLogs, siteLogsCsvStream } from "@/lib/server/admin-audit";

export const dynamic = "force-dynamic";
// A large download is streamed in batches; give it time.
export const maxDuration = 60;

/** The India-time date ("yyyy-MM-dd") of an instant; `back` steps 1 ms back (for an end that is exclusive). */
const istDay = (iso: string | undefined, back = false) => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(t) ? "" : new Date(t - (back ? 1 : 0) + 330 * 60_000).toISOString().slice(0, 10);
};

/** Complete logs: every account's activity in the latest 3 months. `?format=csv` downloads the chosen time frame (times in IST). */
export const GET = adminRoute(async (req) => {
  const sp = Object.fromEntries(new URL(req.url).searchParams.entries());
  if (sp.format === "csv") {
    const from = istDay(sp.since) || sp.from || "3-months";
    const to = istDay(sp.until, true) || sp.to || istDay(new Date().toISOString());
    const name = `totalio-complete-logs-${from}-to-${to}-IST.csv`.replace(/[^\w.-]/g, "");
    return new NextResponse(siteLogsCsvStream(sp), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${name}"`,
        "Cache-Control": "no-store",
      },
    });
  }
  return json(await listSiteLogs(sp));
});
