import { json } from "@/lib/server/http";
import { isCronRequest } from "@/lib/server/cron";
import { runDuePushes } from "@/lib/server/push-broadcast";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * Sends the admin's scheduled app notifications that are due. API traffic already
 * triggers this; for on-time sending when nobody is using Totalio, call it every
 * 5 minutes from an outside cron with "Authorization: Bearer <CRON_SECRET>".
 */
export async function GET(req: Request) {
  if (!isCronRequest(req)) return json({ error: "Not found" }, { status: 404 });
  return json(await runDuePushes());
}
