import { json } from "@/lib/server/http";
import { adminRoute } from "@/lib/server/admin-auth";
import { waitlistCsv, waitlistSummary } from "@/lib/server/waitlist";

export const dynamic = "force-dynamic";

/** Mobile-app waitlist: counts and the latest sign-ups, or `?format=csv` for every email. */
export const GET = adminRoute(async (req) => {
  if (new URL(req.url).searchParams.get("format") === "csv") {
    return new Response(await waitlistCsv(), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="totalio-app-waitlist-${new Date().toISOString().slice(0, 10)}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }
  return json(await waitlistSummary());
});
