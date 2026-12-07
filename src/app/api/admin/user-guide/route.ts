import { json } from "@/lib/server/http";
import { adminRoute } from "@/lib/server/admin-auth";
import { removeUserGuide, saveUserGuide } from "@/lib/server/user-guide";

export const dynamic = "force-dynamic";

/** Body: the PDF's raw bytes (header X-File-Name: its encoded name). Uploads or replaces the user guide. */
export const PUT = adminRoute(async (req) => json(await saveUserGuide(req)));

/** Takes the user guide away; the download option disappears for everyone. */
export const DELETE = adminRoute(async () => {
  await removeUserGuide();
  return json({ ok: true });
});
