import { json, readJson } from "@/lib/server/http";
import { adminRoute } from "@/lib/server/admin-auth";
import { setEmergency } from "@/lib/server/site-controls";

export const dynamic = "force-dynamic";

/** { on, title?, message? }: turn emergency mode on or off, or change its words. */
export const PUT = adminRoute(async (req) => json(await setEmergency(await readJson(req))));
