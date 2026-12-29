import { json } from "@/lib/server/http";
import { isCronRequest } from "@/lib/server/cron";
import { indiaToday, monthlySummaries, planReminders } from "@/lib/server/push-alerts";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Daily push notifications for the mobile app, at 9:00 India time (vercel.json):
 * plan-ending reminders, and on the 1st the monthly spending summary.
 */
export async function GET(req: Request) {
  if (!isCronRequest(req)) return json({ error: "Not found" }, { status: 404 });
  const plan = await planReminders();
  const monthly = indiaToday().endsWith("-01") ? await monthlySummaries() : null;
  return json({ plan, monthly });
}
