import { json, readJson, route } from "@/lib/server/http";
import { requireUser } from "@/lib/server/auth";
import { registerDevice, unregisterDevice } from "@/lib/server/push";

export const dynamic = "force-dynamic";

// Plain route() + requireUser (not authedRoute): a phone must be able to register or
// remove its token even while the plan is locked or the email is still unconfirmed.

/** Mobile app: register this device's Expo push token ({ token, platform, appVersion?, prefs? }). */
export const POST = route(async (req) => json(await registerDevice(await requireUser(), await readJson(req))));

/** Mobile app: stop notifications on this device ({ token }), e.g. when signing out. */
export const DELETE = route(async (req) => json(await unregisterDevice(await requireUser(), await readJson(req))));
