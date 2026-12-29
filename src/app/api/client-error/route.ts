import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Browsers report a page crash here (the "Application error" screen, a page that failed to load),
 * so its real cause shows up in the server logs, searchable as "[client-error]". It only logs:
 * no database, no sign-in needed (a crash can happen before either works).
 *
 * Kept small and safe: at most 8 KB read, fields trimmed, the page path only (never its query,
 * which can hold an email address), no IP address logged, and a per-server rate limit so a
 * crash loop can't flood the logs.
 */

const MAX_BODY = 8_000;
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 30;
let windowStart = 0;
let inWindow = 0;

const clip = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : undefined);

export async function POST(req: Request) {
  const now = Date.now();
  if (now - windowStart > WINDOW_MS) {
    windowStart = now;
    inWindow = 0;
  }
  if (++inWindow > MAX_PER_WINDOW) return new NextResponse(null, { status: 204 });

  try {
    const text = (await req.text()).slice(0, MAX_BODY);
    const body = JSON.parse(text) as Record<string, unknown>;
    const path = clip(body.path, 200)?.split(/[?#]/)[0];
    console.error(
      "[client-error]",
      JSON.stringify({
        kind: clip(body.kind, 40),
        message: clip(body.message, 500),
        digest: clip(body.digest, 80),
        path,
        stack: clip(body.stack, 3000),
        build: clip(body.build, 80),
        ua: req.headers.get("user-agent")?.slice(0, 250),
      }),
    );
  } catch {
    /* a malformed report: ignore */
  }
  return new NextResponse(null, { status: 204 });
}
