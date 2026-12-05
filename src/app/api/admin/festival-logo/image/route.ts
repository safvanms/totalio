import { adminRoute } from "@/lib/server/admin-auth";
import { festivalLogoImage } from "@/lib/server/site-controls";

export const dynamic = "force-dynamic";

/** The uploaded festival logo for the admin preview, whatever its dates. */
export const GET = adminRoute(async () => {
  const img = await festivalLogoImage();
  if (!img) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(img.data), {
    headers: { "Content-Type": img.mime, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
});
