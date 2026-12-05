import { json, readJson } from "@/lib/server/http";
import { adminRoute } from "@/lib/server/admin-auth";
import { removeFestivalLogo, saveFestivalLogo } from "@/lib/server/site-controls";

export const dynamic = "force-dynamic";

/** { image?, name?, startsAt?, endsAt? }: upload or change the festival logo. */
export const PUT = adminRoute(async (req) => json(await saveFestivalLogo(await readJson(req))));

/** Back to the usual Totalio logo. */
export const DELETE = adminRoute(async () => {
  await removeFestivalLogo();
  return json({ ok: true });
});
