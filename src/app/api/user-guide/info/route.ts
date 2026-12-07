import { json } from "@/lib/server/http";
import { userGuideInfo } from "@/lib/server/user-guide";

export const dynamic = "force-dynamic";

/** Whether a user guide is available, and its download link. */
export async function GET() {
  const info = await userGuideInfo();
  return json(info ? { url: info.url } : null, { headers: { "Cache-Control": "public, max-age=60, s-maxage=60" } });
}
