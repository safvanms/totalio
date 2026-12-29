import { json, readJson } from "@/lib/server/http";
import { adminRoute } from "@/lib/server/admin-auth";
import { pushAudienceCount, sendPushBroadcast } from "@/lib/server/push-broadcast";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** ?audience=active → how many people of the group have the app with notifications. */
export const GET = adminRoute(async (req) => json(await pushAudienceCount(new URL(req.url).searchParams.get("audience") ?? undefined)));

/** Send an announcement as a phone notification. */
export const POST = adminRoute(async (req) => json(await sendPushBroadcast(await readJson(req))));
