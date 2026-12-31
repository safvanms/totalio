import { json, route } from "@/lib/server/http";
import { getEmergency } from "@/lib/server/site-controls";

export const dynamic = "force-dynamic";

/**
 * Public: is emergency mode on, and its title and message. Every open page checks it every
 * couple of minutes, so the answer may be up to 30 s old (one read per server, not per page).
 * The API itself still enforces emergency mode within 5 s (assertNoEmergency).
 */
export const GET = route(async () => {
  const e = await getEmergency(30_000);
  return json({ on: e.on, title: e.title, message: e.message }, { headers: { "Cache-Control": "no-store" } });
});
