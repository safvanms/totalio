import "server-only";
import { timingSafeEqual } from "node:crypto";

/**
 * Vercel Cron calls carry "Authorization: Bearer <CRON_SECRET>". Without
 * CRON_SECRET set, cron routes never run.
 */
export function isCronRequest(req: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const given = req.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  return given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}
