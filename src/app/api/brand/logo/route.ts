import { liveFestivalLogo } from "@/lib/server/site-controls";

export const dynamic = "force-dynamic";

/*
 * The logo every page shows: the admin's festival logo while one is set (and
 * inside its dates), otherwise the usual Totalio logo from /public/brand.
 * Cached for a minute, so a change reaches everyone within a minute or two.
 */
const CACHE = "public, max-age=60, s-maxage=60, stale-while-revalidate=300";
const SIZES = [128, 256, 512];

export async function GET(req: Request) {
  const logo = await liveFestivalLogo().catch(() => null);
  if (logo) {
    return new Response(new Uint8Array(logo.data), {
      headers: {
        "Content-Type": logo.mime,
        "Cache-Control": CACHE,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'",
      },
    });
  }
  const asked = Number(new URL(req.url).searchParams.get("s"));
  const size = SIZES.find((s) => s >= asked) ?? 128;
  return new Response(null, { status: 307, headers: { Location: `/brand/logo-${size}.png`, "Cache-Control": CACHE } });
}
