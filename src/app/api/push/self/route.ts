import { z } from "zod";
import { json, readJson } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { requestPushToken, sendPush } from "@/lib/server/push";
import { isEncrypted } from "@/lib/server/vault-mode";
import { ALERT_EVENTS, GENERIC_ALERTS } from "@/lib/alerts";

export const dynamic = "force-dynamic";

const schema = z.object({ events: z.array(z.enum(ALERT_EVENTS)).min(1).max(10) });

/**
 * End-to-end encrypted accounts: the server can't read amounts, so the phone or
 * the website works out a budget or savings alert after a change and asks for
 * it here. Only fixed, generic texts are sent ("One of your budgets passed its
 * warning level"), never names or amounts, to the person's other devices.
 * Normal accounts get detailed alerts from the server itself, so this does nothing for them.
 */
export const POST = authedRoute(async (req, _ctx, user) => {
  const { events } = schema.parse(await readJson(req));
  if (user.viaAdmin || user.isDemo || !(await isEncrypted(user.id))) return json({ sent: 0 });
  const except = requestPushToken(req);
  let sent = 0;
  for (const e of new Set(events)) {
    const g = GENERIC_ALERTS[e];
    sent += await sendPush(user.id, { kind: g.kind, title: g.title, body: g.body, data: { url: g.url } }, { except });
  }
  return json({ sent });
});
