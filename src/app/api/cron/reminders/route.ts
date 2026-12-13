import { timingSafeEqual } from "node:crypto";
import { json } from "@/lib/server/http";
import { planReminders } from "@/lib/server/push-alerts";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Daily push reminders for the mobile app (plan ending soon). Called by Vercel Cron
 * (vercel.json), which sends "Authorization: Bearer <CRON_SECRET>". Without
 * CRON_SECRET set, it does nothing.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const given = req.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  if (!secret || given.length !== expected.length || !timingSafeEqual(Buffer.from(given), Buffer.from(expected))) {
    return json({ error: "Not found" }, { status: 404 });
  }
  return json(await planReminders());
}
