import { json } from "@/lib/server/http";
import { isCronRequest } from "@/lib/server/cron";
import { weeklySummaries } from "@/lib/server/push-alerts";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Sunday 7:00 pm India time (vercel.json): the weekly spending summary for the mobile app. */
export async function GET(req: Request) {
  if (!isCronRequest(req)) return json({ error: "Not found" }, { status: 404 });
  return json(await weeklySummaries());
}
