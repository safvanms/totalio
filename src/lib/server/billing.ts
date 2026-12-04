import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { addMonths, addYears } from "date-fns";
import { prisma } from "./db";
import { HttpError, notFound } from "./http";
import { audit } from "./audit";
import type { SessionUser } from "./auth";
import { computeBilling, priceLabel, TRIAL_TEST_MODE, type BillingStatus, type PaymentRow } from "@/lib/billing";
import { DEFAULT_PLAN_ID, durationLabel, PLAN_DEFS, periodLabel, type PlanOffer } from "@/lib/plans";

/*
 * Razorpay (https://razorpay.com/docs/payments/server-integration/nodejs/)
 *   RAZORPAY_KEY_ID          rzp_live_… (or rzp_test_… while testing)
 *   RAZORPAY_KEY_SECRET      its secret (server only)
 *   RAZORPAY_WEBHOOK_SECRET  optional: secret of a webhook pointing at /api/billing/webhook
 *   BILLING_PRICE_INR        yearly plan price in rupees (default 199)
 *   PLAN_<ID>_INR            price override for any other plan in src/lib/plans.ts
 *
 * Flow: the server creates an order → Razorpay Checkout takes the payment in
 * the browser → the server verifies the signature, confirms the payment with
 * Razorpay (capturing it if needed) and unlocks 1 year. The webhook does the
 * same if the browser closes before that. Each order is applied once.
 *
 * Billing is off (no limits for anyone) until both keys are set.
 */

function env(name: string): string {
  const raw = (process.env[name] ?? "").trim();
  const m = /^(["'])([\s\S]*)\1$/.exec(raw);
  return m ? m[2] : raw;
}

export function billingEnabled(): boolean {
  return !!env("RAZORPAY_KEY_ID") && !!env("RAZORPAY_KEY_SECRET");
}

function apiBase() {
  return (env("RAZORPAY_API_URL") || "https://api.razorpay.com").replace(/\/+$/, "");
}

function rupeesFor(id: string, fallback: number): number {
  const raw = id === "yearly" ? env("BILLING_PRICE_INR") : env(`PLAN_${id.toUpperCase()}_INR`);
  const n = Number(raw || fallback);
  return Number.isFinite(n) && n >= 1 ? n : fallback;
}

/** Every plan with its price; `all` includes plans no longer on sale (for old payments). */
export function plans(opts: { all?: boolean } = {}): PlanOffer[] {
  return PLAN_DEFS.filter((p) => opts.all || p.active)
    .map((p) => {
      const amount = Math.round(rupeesFor(p.id, p.inr) * 100);
      const label = priceLabel(amount, "INR");
      const period = periodLabel(p.months);
      return {
        id: p.id,
        name: p.name,
        tagline: p.tagline,
        months: p.months,
        features: p.features,
        highlight: !!p.highlight,
        badge: p.badge ?? null,
        amount,
        currency: "INR",
        label,
        period,
        perPeriod: `${label} / ${period}`,
      };
    })
    .sort((a, b) => Number(b.highlight) - Number(a.highlight) || a.months - b.months);
}

export function planById(id: string | null | undefined, opts: { all?: boolean } = {}): PlanOffer | null {
  return plans(opts).find((p) => p.id === (id || DEFAULT_PLAN_ID)) ?? null;
}

/** The default plan's price (the yearly plan). */
export function price(): BillingStatus["price"] {
  const p = planById(DEFAULT_PLAN_ID, { all: true })!;
  return { amount: p.amount, currency: p.currency, label: p.label };
}

async function razorpay<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const auth = Buffer.from(`${env("RAZORPAY_KEY_ID")}:${env("RAZORPAY_KEY_SECRET")}`).toString("base64");
  const res = await fetch(`${apiBase()}/v1${path}`, {
    method: init.method ?? "GET",
    headers: { Authorization: `Basic ${auth}`, ...(init.body ? { "Content-Type": "application/json" } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  const data = (await res.json().catch(() => null)) as (T & { error?: { description?: string } }) | null;
  if (!res.ok || !data) {
    console.error(`[billing] Razorpay ${path} failed (${res.status}):`, data?.error?.description ?? "");
    throw new HttpError(502, "The payment service didn't respond. Please try again in a moment.");
  }
  return data;
}

const sameHex = (a: string, b: string) => {
  const x = Buffer.from(a, "utf8");
  const y = Buffer.from(b, "utf8");
  return x.length === y.length && timingSafeEqual(x, y);
};

/* Status ---------------------------------------------------------------- */

const OFF = (p: BillingStatus["price"]): BillingStatus => ({
  state: "off",
  endingSoon: false,
  freeDaysLeft: 0,
  freeEntriesLeft: 0,
  entries: 0,
  daysUsed: 0,
  paidUntil: null,
  paidDaysLeft: 0,
  expired: false,
  canPay: false,
  price: p,
  plans: plans(),
});

export async function getBilling(user: Pick<SessionUser, "id" | "isDemo" | "viaAdmin">): Promise<BillingStatus> {
  const p = price();
  if (!billingEnabled() || user.isDemo) return OFF(p);
  const row = await prisma.user.findUnique({
    where: { id: user.id },
    select: { createdAt: true, paidUntil: true, trialEndedAt: true, expensesAdded: true },
  });
  if (!row) return OFF(p);
  // Accounts from before this counter existed: count what they have.
  const entries = row.trialEndedAt ? row.expensesAdded : Math.max(row.expensesAdded, await prisma.expense.count({ where: { userId: user.id } }));
  const status = computeBilling({ createdAt: row.createdAt, entries, paidUntil: row.paidUntil, trialEndedAt: row.trialEndedAt }, p, undefined, plans());
  if (status.state === "locked" && !row.paidUntil && !row.trialEndedAt && !TRIAL_TEST_MODE) {
    // Remember that the free plan ended, so deleting entries can't restart it.
    await prisma.user.update({ where: { id: user.id }, data: { trialEndedAt: new Date(), expensesAdded: entries } });
    await audit({ userId: user.id, actor: "system", action: "billing.free_ended", summary: `Free plan ended (${entries} entries over ${status.daysUsed} days)` });
  }
  // The admin looking inside an account is never blocked, but sees the real status.
  return status;
}

/** API paths a locked account can still use: sign-in/out, account, paying, and downloading its own data. */
function allowedWhileLocked(method: string, path: string) {
  if (path.startsWith("/api/auth/") || path.startsWith("/api/billing") || path.startsWith("/api/demo")) return true;
  if (method === "GET" && (path === "/api/backup" || path === "/api/settings")) return true;
  return false;
}

/** Called for every signed-in API request. */
export async function assertCanUse(user: SessionUser, req: Request) {
  if (!billingEnabled() || user.isDemo || user.viaAdmin) return;
  const path = new URL(req.url).pathname;
  if (allowedWhileLocked(req.method, path)) return;
  const s = await getBilling(user);
  if (s.state === "locked") {
    throw new HttpError(
      402,
      s.expired ? "Your Totalio plan has ended. Renew to keep using the app." : "Your free plan has ended. Upgrade to keep using Totalio.",
      { billing: "locked" },
    );
  }
}

/** Counts new entries toward the free plan (call after expenses are created). */
export async function countEntries(userId: string, n: number) {
  if (n > 0) await prisma.user.update({ where: { id: userId }, data: { expensesAdded: { increment: n } } }).catch(() => {});
}

/* Paying ---------------------------------------------------------------- */

interface RzpOrder {
  id: string;
  amount: number;
  currency: string;
  status: string;
}
interface RzpPayment {
  id: string;
  order_id: string;
  amount: number;
  currency: string;
  status: "created" | "authorized" | "captured" | "refunded" | "failed";
  method?: string;
}

export async function createOrder(user: SessionUser, planId?: unknown) {
  if (!billingEnabled()) throw new HttpError(404, "Payments aren't set up on this site.");
  if (user.isDemo) throw new HttpError(409, "The demo is free. Exit the demo to upgrade your own account.");
  if (user.viaAdmin) throw new HttpError(409, "Only the account owner can pay. Use “Give 1 year” in /admin instead.");
  const s = await getBilling(user);
  if (!s.canPay) throw new HttpError(409, "You're already subscribed. You can renew in the last 3 days of your plan.");

  const p = planById(typeof planId === "string" ? planId : null);
  if (!p) throw new HttpError(400, "That plan isn't available. Refresh the page and choose a plan.");
  const order = await razorpay<RzpOrder>("/orders", {
    method: "POST",
    body: { amount: p.amount, currency: p.currency, receipt: `totalio_${Date.now()}`, notes: { userId: user.id, plan: p.id } },
  });
  await prisma.payment.create({ data: { userId: user.id, orderId: order.id, amount: order.amount, currency: order.currency, status: "created", plan: p.id } });
  await audit({ userId: user.id, action: "billing.checkout", entityId: order.id, summary: `Started a payment of ${p.label} for the ${p.name} plan (${durationLabel(p.months)})` });
  const u = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { name: true, email: true } });
  return {
    keyId: env("RAZORPAY_KEY_ID"),
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    name: u.name,
    email: u.email,
    description: `${p.name} plan · ${durationLabel(p.months)} of Totalio`,
  };
}

/** Marks an order paid and adds the plan's access (a year for "yearly"), once. Returns the new end date. */
async function applyPayment(orderId: string, payment: RzpPayment, source: "checkout" | "webhook"): Promise<Date | null> {
  const row = await prisma.payment.findUnique({ where: { orderId } });
  if (!row) return null;
  if (row.status === "paid") return row.periodEnd;
  if (payment.amount !== row.amount || payment.currency !== row.currency) {
    console.error(`[billing] amount mismatch for ${orderId}: ${payment.amount} ${payment.currency}`);
    throw new HttpError(400, "The payment amount doesn't match the order.");
  }
  return prisma.$transaction(async (tx) => {
    // Only one caller (browser or webhook) gets to apply it.
    const claimed = await tx.payment.updateMany({ where: { id: row.id, status: { not: "paid" } }, data: { status: "paid" } });
    if (!claimed.count) return (await tx.payment.findUnique({ where: { id: row.id } }))?.periodEnd ?? null;
    const user = await tx.user.findUniqueOrThrow({ where: { id: row.userId }, select: { paidUntil: true } });
    const now = new Date();
    // From today, or from the end of the current access when renewing early.
    const start = user.paidUntil && user.paidUntil > now ? user.paidUntil : now;
    const months = planById(row.plan, { all: true })?.months ?? 12;
    const end = addMonths(start, months);
    await tx.payment.update({
      where: { id: row.id },
      data: { paymentId: payment.id, method: payment.method ?? null, paidAt: now, periodStart: start, periodEnd: end },
    });
    await tx.user.update({ where: { id: row.userId }, data: { paidUntil: end } });
    return end;
  }).then(async (end) => {
    await audit({
      userId: row.userId,
      actor: source === "webhook" ? "system" : "user",
      action: "billing.paid",
      entityId: payment.id,
      summary: `Paid ${priceLabel(row.amount, row.currency)} via Razorpay${payment.method ? ` (${payment.method})` : ""}; access until ${end?.toISOString().slice(0, 10)}`,
      details: { orderId, paymentId: payment.id, amount: row.amount, currency: row.currency },
    });
    return end;
  });
}

/** Confirms with Razorpay that the payment went through; captures an authorized one. */
async function confirmedPayment(paymentId: string): Promise<RzpPayment> {
  let p = await razorpay<RzpPayment>(`/payments/${encodeURIComponent(paymentId)}`);
  if (p.status === "authorized") {
    p = await razorpay<RzpPayment>(`/payments/${encodeURIComponent(paymentId)}/capture`, { method: "POST", body: { amount: p.amount, currency: p.currency } });
  }
  if (p.status !== "captured") throw new HttpError(402, "The payment didn't go through. You haven't been charged.");
  return p;
}

/** The browser's Checkout success callback. */
export async function verifyCheckout(user: SessionUser, input: unknown) {
  const b = (input ?? {}) as Record<string, unknown>;
  const orderId = String(b.razorpay_order_id ?? "");
  const paymentId = String(b.razorpay_payment_id ?? "");
  const signature = String(b.razorpay_signature ?? "");
  if (!/^order_\w{6,40}$/.test(orderId) || !/^pay_\w{6,40}$/.test(paymentId) || !/^[a-f0-9]{64}$/.test(signature)) {
    throw new HttpError(400, "Invalid payment details.");
  }
  const order = await prisma.payment.findUnique({ where: { orderId } });
  if (!order || order.userId !== user.id) throw notFound("Payment");
  const expected = createHmac("sha256", env("RAZORPAY_KEY_SECRET")).update(`${orderId}|${paymentId}`).digest("hex");
  if (!sameHex(expected, signature)) throw new HttpError(400, "The payment couldn't be verified.");
  const payment = await confirmedPayment(paymentId);
  if (payment.order_id !== orderId) throw new HttpError(400, "The payment couldn't be verified.");
  const end = await applyPayment(orderId, payment, "checkout");
  return { paidUntil: end?.toISOString() ?? null, billing: await getBilling(user) };
}

/** Razorpay webhook (payment.captured / order.paid). Needs RAZORPAY_WEBHOOK_SECRET. */
export async function handleWebhook(req: Request) {
  const secret = env("RAZORPAY_WEBHOOK_SECRET");
  if (!secret || !billingEnabled()) return { ok: false, status: 404 };
  const body = await req.text();
  const sig = req.headers.get("x-razorpay-signature") ?? "";
  const expected = createHmac("sha256", secret).update(body).digest("hex");
  if (!sameHex(expected, sig)) return { ok: false, status: 400 };
  let event: { event?: string; payload?: { payment?: { entity?: RzpPayment } } };
  try {
    event = JSON.parse(body);
  } catch {
    return { ok: false, status: 400 };
  }
  const p = event.payload?.payment?.entity;
  if ((event.event === "payment.captured" || event.event === "order.paid") && p?.order_id && p.status === "captured") {
    await applyPayment(p.order_id, p, "webhook");
  } else if (event.event === "payment.failed" && p?.order_id) {
    await prisma.payment.updateMany({ where: { orderId: p.order_id, status: "created" }, data: { status: "failed", paymentId: p.id } }).catch(() => {});
  }
  return { ok: true, status: 200 };
}

/* History & admin ---------------------------------------------------------- */

export async function listPayments(userId: string, onlySettled = true): Promise<PaymentRow[]> {
  const rows = await prisma.payment.findMany({
    where: { userId, ...(onlySettled ? { status: "paid" } : {}) },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  const iso = (d: Date | null) => (d ? d.toISOString() : null);
  return rows.map((r) => ({
    id: r.id,
    provider: r.provider,
    orderId: r.orderId,
    paymentId: r.paymentId,
    amount: r.amount,
    currency: r.currency,
    status: r.status,
    method: r.method,
    plan: r.plan ?? (r.provider === "admin" ? null : DEFAULT_PLAN_ID),
    planName: r.provider === "admin" ? null : (planById(r.plan, { all: true })?.name ?? null),
    periodStart: iso(r.periodStart),
    periodEnd: iso(r.periodEnd),
    paidAt: iso(r.paidAt),
    createdAt: r.createdAt.toISOString(),
  }));
}

/** Admin: a free year (e.g. paid another way), stacked after any current year. */
export async function adminGrantYear(userId: string) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { paidUntil: true } });
  if (!u) throw notFound("User");
  const now = new Date();
  const start = u.paidUntil && u.paidUntil > now ? u.paidUntil : now;
  const end = addYears(start, 1);
  await prisma.$transaction([
    prisma.payment.create({ data: { userId, provider: "admin", amount: 0, status: "paid", paidAt: now, periodStart: start, periodEnd: end } }),
    prisma.user.update({ where: { id: userId }, data: { paidUntil: end } }),
  ]);
  await audit({ userId, actor: "admin", action: "admin.plan_grant", summary: `Admin gave 1 year of access (until ${end.toISOString().slice(0, 10)})` });
}

/** Admin: end paid access now. */
export async function adminEndPlan(userId: string) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { paidUntil: true } });
  if (!u) throw notFound("User");
  if (!u.paidUntil || u.paidUntil <= new Date()) throw new HttpError(409, "This account has no active paid plan.");
  await prisma.user.update({ where: { id: userId }, data: { paidUntil: new Date() } });
  await audit({ userId, actor: "admin", action: "admin.plan_end", summary: "Admin ended the paid plan" });
}
