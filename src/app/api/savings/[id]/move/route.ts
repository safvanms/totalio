import { after } from "next/server";
import { json, readJson } from "@/lib/server/http";
import { authedRoute } from "@/lib/server/auth";
import { moveSaving } from "@/lib/server/savings";
import { requestPushToken } from "@/lib/server/push";
import { savingMilestoneAfter } from "@/lib/server/push-alerts";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Put money into the Savings, or take it out. */
export const POST = authedRoute<Ctx>(async (req, { params }, user) => {
  const id = (await params).id;
  const row = await moveSaving(user.id, id, await readJson(req));
  // Passing 25 / 50 / 75 % or the target: a push to the person's other phones (after the response is sent).
  if (row.amount < 0 && !user.viaAdmin && !user.isDemo) {
    const except = requestPushToken(req);
    after(() => savingMilestoneAfter(user.id, id, row.id, except).catch((e) => console.error("[push] saving milestone failed:", e)));
  }
  return json(row, { status: 201 });
});
