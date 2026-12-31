import { NextResponse } from "next/server";
import { prisma } from "@/lib/server/db";
import { within } from "@/lib/server/deadline";

export const dynamic = "force-dynamic";

/**
 * Is the server able to reach the database right now? The "taking longer than usual" screen
 * (components/shared/page-retry.tsx) asks this to tell a server problem from a connection
 * problem, and reloads the page as soon as it answers ok. No sign-in, no data: 200 or 503.
 */
export async function GET() {
  const headers = { "cache-control": "no-store" };
  try {
    await within(prisma.$queryRaw`SELECT 1`, 8_000);
    return NextResponse.json({ ok: true }, { headers });
  } catch (e) {
    console.warn("[health] database not reachable:", (e as Error)?.message?.split("\n").pop()?.slice(0, 160));
    return NextResponse.json({ ok: false }, { status: 503, headers });
  }
}
