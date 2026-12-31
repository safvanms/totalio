import { json } from "@/lib/server/http";
import { adminRoute } from "@/lib/server/admin-auth";
import { listScheduledPushes } from "@/lib/server/push-broadcast";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Scheduled app notifications: waiting ones, then the latest sent. Sends any that are due first. */
export const GET = adminRoute(async () => json(await listScheduledPushes()));
