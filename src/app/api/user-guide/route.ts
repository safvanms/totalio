import { userGuideFile } from "@/lib/server/user-guide";
import { USER_GUIDE_FILENAME } from "@/lib/user-guide";

export const dynamic = "force-dynamic";

/** Downloads the user guide PDF the admin uploaded. It holds no personal data, so anyone can get it. */
export async function GET() {
  const file = await userGuideFile().catch(() => null);
  if (!file) return new Response("The user guide isn't available right now.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  return new Response(new Uint8Array(file.data), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(file.data.length),
      "Content-Disposition": `attachment; filename="${USER_GUIDE_FILENAME}"`,
      // Links carry ?v=<upload time>, so a new upload is never served from an old cache.
      "Cache-Control": "public, max-age=300, s-maxage=300",
      "Last-Modified": file.updatedAt.toUTCString(),
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox",
    },
  });
}
