import { after } from "next/server";
import { json, readJson } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { moveSaving } from "@/lib/server/savings";
import { requestPushToken } from "@/lib/server/push";
import { savingAlertAfter } from "@/lib/server/push-alerts";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Put money into the Savings, or take it out. */
export const POST = authedRoute<Ctx>(async (req, { params }, user) => {
  const id = (await params).id;
  const row = await moveSaving(user.id, id, await readJson(req));
  // A milestone (to the person's other phones) or money taken out (to every phone): sent after the response.
  if (!user.viaAdmin && !user.isDemo) {
    const except = requestPushToken(req);
    after(() => savingAlertAfter(user.id, id, row.id, except).catch((e: unknown) => console.error("[push] saving alert failed:", e)));
  }
  return json(row, { status: 201 });
});
