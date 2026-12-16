/**
 * Ad and analytics conversion tracking: Meta Pixel and Google Analytics 4.
 *
 * <Tracking /> (root layout) calls initTracking() with the IDs; every helper
 * below does nothing until then, so it is safe to call anywhere, including in
 * development and on preview deployments, where tracking is off.
 *
 * Only page views and these conversions are sent: never entries, amounts the
 * user typed, names or emails.
 */

type Fbq = ((...args: unknown[]) => void) & { callMethod?: (...a: unknown[]) => void; queue: unknown[]; push: Fbq; loaded: boolean; version: string };

declare global {
  interface Window {
    fbq?: Fbq;
    _fbq?: Fbq;
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

let meta = false;
let ga = false;

/** Sets up the fbq / gtag queues (the scripts themselves load via next/script) and sends nothing yet. */
export function initTracking({ metaPixelId, gaId }: { metaPixelId?: string; gaId?: string }) {
  if (typeof window === "undefined") return;
  if (metaPixelId && !meta) {
    if (!window.fbq) {
      // Same queue stub as Meta's snippet; fbevents.js replays it once loaded.
      const n = function (...args: unknown[]) {
        if (n.callMethod) n.callMethod(...args);
        else n.queue.push(args);
      } as Fbq;
      n.push = n;
      n.loaded = true;
      n.version = "2.0";
      n.queue = [];
      window.fbq = n;
      if (!window._fbq) window._fbq = n;
    }
    // No automatic events: they read button text, which in this app can be the user's own data.
    window.fbq("set", "autoConfig", false, metaPixelId);
    window.fbq("init", metaPixelId);
    meta = true;
  }
  if (gaId && !ga) {
    window.dataLayer = window.dataLayer || [];
    // gtag must push the arguments object itself, not an array.
    window.gtag = function gtag() {
      // eslint-disable-next-line prefer-rest-params
      window.dataLayer!.push(arguments);
    };
    window.gtag("js", new Date());
    // GA4's enhanced measurement records later client-side navigations (history changes) itself.
    window.gtag("config", gaId);
    ga = true;
  }
}

/** Meta PageView. GA4 records page views on its own (see initTracking). */
export function trackPageView() {
  if (meta) window.fbq?.("track", "PageView");
}

export type SignupMethod = "email" | "google" | "apple";

/** A new account was created. */
export function trackSignUp(method: SignupMethod) {
  if (meta) window.fbq?.("track", "CompleteRegistration", { status: true, content_name: method });
  if (ga) window.gtag?.("event", "sign_up", { method });
}

type Checkout = { planId?: string; planName?: string; amountMinor: number; currency: string };

const items = (c: Checkout) => [{ item_id: c.planId ?? "plan", item_name: c.planName ?? "Totalio plan", price: c.amountMinor / 100, quantity: 1 }];

/** Razorpay Checkout opened for a plan. */
export function trackBeginCheckout(c: Checkout & { orderId: string }) {
  const value = c.amountMinor / 100;
  if (meta) window.fbq?.("track", "InitiateCheckout", { value, currency: c.currency, content_ids: [c.planId ?? "plan"], content_type: "product", num_items: 1 }, { eventID: `checkout_${c.orderId}` });
  if (ga) window.gtag?.("event", "begin_checkout", { value, currency: c.currency, items: items(c) });
}

/** A payment was verified by the server. The payment id deduplicates retries (and a future Conversions API). */
export function trackPurchase(c: Checkout & { paymentId: string }) {
  const value = c.amountMinor / 100;
  if (meta) window.fbq?.("track", "Purchase", { value, currency: c.currency, content_ids: [c.planId ?? "plan"], content_type: "product", num_items: 1 }, { eventID: c.paymentId });
  if (ga) window.gtag?.("event", "purchase", { transaction_id: c.paymentId, value, currency: c.currency, items: items(c) });
}

/**
 * Sign-ups end in a full page load (window.location.assign or a server
 * redirect), which can cancel a request sent just before it. So the sign-up is
 * noted in a short-lived cookie and <Tracking /> reports it on the next page.
 * The OAuth callback sets the same cookie on the server.
 */
export const SIGNUP_COOKIE = "tl_signup";

export function queueSignUp(method: SignupMethod) {
  document.cookie = `${SIGNUP_COOKIE}=${method}; Path=/; Max-Age=600; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
}

/** Reports and clears a queued sign-up, if any. */
export function flushQueuedSignUp() {
  const m = document.cookie.match(new RegExp(`(?:^|; )${SIGNUP_COOKIE}=(email|google|apple)(?:;|$)`));
  if (!m) return;
  document.cookie = `${SIGNUP_COOKIE}=; Path=/; Max-Age=0`;
  trackSignUp(m[1] as SignupMethod);
}
