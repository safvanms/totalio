import { json, route } from "@/lib/server/http";
import { getEmergency } from "@/lib/server/site-controls";

export const dynamic = "force-dynamic";

/** Public: is emergency mode on, and its title and message. The pages check it every little while. */
export const GET = route(async () => {
  const e = await getEmergency();
  return json({ on: e.on, title: e.title, message: e.message }, { headers: { "Cache-Control": "no-store" } });
});
