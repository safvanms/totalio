import { handleCallback } from "@/lib/server/oauth";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ provider: string }> };

// Not wrapped in route(): Apple posts here from appleid.apple.com (cross-site).
// The one-time state (cookie + server-side row) is the CSRF protection.
export async function GET(req: Request, { params }: Ctx) {
  return handleCallback(req, (await params).provider);
}

export async function POST(req: Request, { params }: Ctx) {
  return handleCallback(req, (await params).provider);
}
