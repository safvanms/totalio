import { NextResponse } from "next/server";
import { handleWebhook } from "@/lib/server/billing";

export const dynamic = "force-dynamic";

/**
 * Razorpay webhook (Dashboard → Settings → Webhooks): events payment.captured,
 * order.paid and payment.failed, secret = RAZORPAY_WEBHOOK_SECRET. Unlocks the
 * year even if the payer closed the browser before returning to Totalio.
 */
export async function POST(req: Request) {
  try {
    const r = await handleWebhook(req);
    return NextResponse.json({ ok: r.ok }, { status: r.status });
  } catch (e) {
    console.error("[billing] webhook failed:", (e as Error).message);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
