import { Platform } from "react-native";
import * as WebBrowser from "expo-web-browser";
import RazorpayCheckout, { type RazorpayFailure } from "react-native-razorpay";
import type { BillingStatus } from "@/lib/billing";
import { api } from "~/lib/api";
import { API_URL, IOS_PAYMENTS } from "~/lib/config";

/*
 * Payments, the same API as the website (components/billing/billing.tsx):
 * POST /api/billing/order → Razorpay Checkout (native SDK here) → POST /api/billing/verify.
 * On iOS the build can be set to pay on the website instead (EXPO_PUBLIC_IOS_PAYMENTS=web).
 */

export const PAY_ON_WEB = Platform.OS === "ios" && IOS_PAYMENTS === "web";

interface Order {
  keyId: string;
  orderId: string;
  amount: number;
  currency: string;
  name: string;
  email: string;
  description?: string;
}

/** Razorpay's error payload: sometimes `description` is itself a JSON string. */
function failureText(f: RazorpayFailure): { cancelled: boolean; message: string } {
  let description = f.description ?? f.error?.description ?? "";
  try {
    const inner = JSON.parse(description) as { error?: { description?: string; reason?: string } };
    if (inner?.error?.description) description = inner.error.description;
  } catch {
    /* plain text */
  }
  // Android: code 0 = closed by the payer; iOS: 2. Both also say "cancelled".
  const cancelled = f.code === 0 || f.code === 2 || f.code === "0" || f.code === "2" || /cancel/i.test(description) || f.error?.reason === "payment_cancelled";
  return { cancelled, message: description || "The payment failed. Try another method." };
}

/** Opens Razorpay Checkout for a plan; resolves when the payment is verified, null if closed. */
export async function payWithRazorpay(planId?: string): Promise<BillingStatus | null> {
  const order = await api<Order>("/api/billing/order", { method: "POST", json: { plan: planId } });
  let result;
  try {
    result = await RazorpayCheckout.open({
      key: order.keyId,
      order_id: order.orderId,
      amount: order.amount,
      currency: order.currency,
      name: "Totalio",
      description: order.description ?? "Totalio plan",
      prefill: { name: order.name, email: order.email },
      theme: { color: "#6d28d9" },
      retry: { enabled: true, max_count: 3 },
    });
  } catch (e) {
    const f = failureText(e as RazorpayFailure);
    if (f.cancelled) return null;
    throw new Error(f.message);
  }
  const res = await api<{ billing: BillingStatus }>("/api/billing/verify", {
    method: "POST",
    json: { razorpay_order_id: result.razorpay_order_id, razorpay_payment_id: result.razorpay_payment_id, razorpay_signature: result.razorpay_signature },
  });
  return res.billing;
}

/** iOS "pay on the website": opens the pricing page; the caller refreshes the plan when it closes. */
export async function openWebPricing() {
  await WebBrowser.openBrowserAsync(`${API_URL}/pricing`, { presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET }).catch(() => {});
}

export const fmtDate = (iso: string | null, month: "short" | "long" = "short") =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month, year: "numeric" }) : "—";
