import { json } from "@/lib/server/http";
import { isCronRequest } from "@/lib/server/cron";
import { indiaToday, monthlySummaries, planReminders } from "@/lib/server/push-alerts";
import { runDuePushes } from "@/lib/server/push-broadcast";
import { purgeOldData } from "@/lib/server/retention";
import { purgeOldUsage, withUsageLabel } from "@/lib/server/db-usage";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Daily push notifications for the mobile app, at 9:00 India time (vercel.json):
 * plan-ending reminders, on the 1st the monthly spending summary, and any due scheduled announcement.
 * Also deletes data older than 13 months (lib/server/retention.ts).
 */
export async function GET(req: Request) {
  if (!isCronRequest(req)) return json({ error: "Not found" }, { status: 404 });
  return withUsageLabel("Daily job (reminders, summaries, clean-up)", () => daily());
}

async function daily() {
  const plan = await planReminders();
  const monthly = indiaToday().endsWith("-01") ? await monthlySummaries() : null;
  const scheduled = await runDuePushes();
  const purged = await purgeOldData().catch((e) => {
    console.error("[retention] purge failed:", (e as Error).message);
    return null;
  });
  await purgeOldUsage().catch(() => {});
  return json({ plan, monthly, scheduled, purged });
}
