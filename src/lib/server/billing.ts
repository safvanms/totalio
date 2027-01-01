import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { prisma } from "./db";
import { HttpError, notFound } from "./http";
import { audit } from "./audit";
import { coalesce } from "./coalesce";
import { planRowOf, type PlanRow, type SessionUser } from "./auth";
import { accessPeriod, computeBilling, priceLabel, TRIAL_TEST_MODE, type BillingStatus, type PaymentRow } from "@/lib/billing";
import { BUSINESS_PLAN_ID, DEFAULT_PLAN_ID, durationLabel, GENERAL_PLAN_ID, PLAN_DEFS, periodLabel, type PlanOffer, type PlanTier } from "@/lib/plans";

/*
 * Razorpay (https://razorpay.com/docs/payments/server-integration/nodejs/)
 *   RAZORPAY_KEY_ID          rzp_live_… (or rzp_test_… while testing)
 *   RAZORPAY_KEY_SECRET      its secret (server only)
 *   RAZORPAY_WEBHOOK_SECRET  optional: secret of a webhook pointing at /api/billing/webhook
 *   BILLING_PRICE_INR        General first-subscription price in rupees (default 199)
 *   PLAN_<ID>_INR            first-subscription price of any other plan (Business default 499)
 *   PLAN_<ID>_RENEWAL_INR    price of every later payment (defaults: PLAN_YEARLY_RENEWAL_INR 499,
 *                            PLAN_BUSINESS_RENEWAL_INR 999)
 *   BUSINESS_PLAN_ENABLED    "1" puts Totalio Business on sale. Admin can grant it either way.
 *
 * A person who has never paid online sees and pays the first-subscription prices; once they
 * have paid, they see and pay the later prices (renewals, and coming back after a plan ended).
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

/** A plan's price in rupees: the first-subscription price, or the price of every payment after it. */
function rupeesFor(id: string, fallback: number, first: boolean): number {
  const raw = first ? (id === "yearly" ? env("BILLING_PRICE_INR") : env(`PLAN_${id.toUpperCase()}_INR`)) : env(`PLAN_${id.toUpperCase()}_RENEWAL_INR`);
  const n = Number(raw || fallback);
  return Number.isFinite(n) && n >= 1 ? n : fallback;
}

/** Totalio Business is sold only once BUSINESS_PLAN_ENABLED=1 (its features are released in stages). */
export const businessOnSale = () => env("BUSINESS_PLAN_ENABLED") === "1";

/**
 * Every plan with its price; `all` includes plans no longer on sale (for old payments and admin grants).
 * `first` (the default, also for signed-out visitors): the first-subscription price; false for
 * someone who has paid before.
 */
export function plans(opts: { all?: boolean; first?: boolean } = {}): PlanOffer[] {
  const first = opts.first ?? true;
  return PLAN_DEFS.filter((p) => opts.all || (p.active && (p.tier !== "business" || businessOnSale())))
    .map((p) => {
      const laterAmount = Math.round(rupeesFor(p.id, p.inr, false) * 100);
      // The first price never goes above the later one (a mistyped override can't make paying again cheaper).
      const amount = first ? Math.min(laterAmount, Math.round(rupeesFor(p.id, p.firstInr, true) * 100)) : laterAmount;
      const label = priceLabel(amount, "INR");
      const period = periodLabel(p.months);
      return {
        id: p.id,
        tier: p.tier,
        name: p.name,
        tagline: p.tagline,
        months: p.months,
        features: p.features,
        highlight: !!p.highlight,
        badge: p.badge ?? null,
        amount,
        currency: "INR",
        label,
        first,
        laterAmount,
        laterLabel: priceLabel(laterAmount, "INR"),
        period,
        perPeriod: `${label} / ${period}`,
      };
    })
    .sort((a, b) => Number(b.highlight) - Number(a.highlight) || a.months - b.months || a.amount - b.amount);
}

export function planById(id: string | null | undefined, opts: { all?: boolean; first?: boolean } = {}): PlanOffer | null {
  return plans(opts).find((p) => p.id === (id || DEFAULT_PLAN_ID)) ?? null;
}

/**
 * The plan of the access that covers `at`: Business when a Business payment covers it,
 * otherwise General. Null when no paid access covers it.
 */
export async function tierAt(userId: string, at?: Date): Promise<PlanTier | null> {
  return at ? readTier(userId, at) : tierNow(userId);
}
/** The plan running now: requests asking together share one lookup (coalesce.ts), nothing is kept. */
const tierNow = coalesce(
  (userId: string) => userId,
  (userId: string) => readTier(userId, new Date()),
);
async function readTier(userId: string, at: Date): Promise<PlanTier | null> {
  const rows = await prisma.payment.findMany({
    where: { userId, status: "paid", periodStart: { lte: at }, periodEnd: { gt: at } },
    select: { plan: true },
  });
  if (!rows.length) return null;
  return rows.some((r) => planById(r.plan, { all: true })?.tier === "business") ? "business" : "general";
}

/** Someone's paid plans (paid online or given by the admin), oldest first. */
/** After a plan changes: lookups still running from before the change aren't shared with later requests. */
function forgetPlanLookups(userId: string) {
  paidHistory.forget(userId);
  tierNow.forget(userId);
}

const paidHistory = coalesce(
  (userId: string) => userId,
  (userId: string) =>
    prisma.payment.findMany({
      where: { userId, status: "paid" },
      orderBy: { createdAt: "asc" },
      select: { provider: true, amount: true, plan: true, periodStart: true, periodEnd: true },
    }),
);

/**
 * The next payment is a first subscription while the person has never paid online.
 * Plans given free by the admin don't count.
 */
export function isFirstSubscription(history: { provider: string; amount: number }[]): boolean {
  return !history.some((r) => r.provider === "razorpay" && r.amount > 0);
}

/**
 * Price of the General → Business upgrade: the difference between the two plans, at the prices of
 * the General plan running now. If it was the person's first subscription (₹199), the upgrade is
 * ₹499 − ₹199; after that (₹499), it is ₹999 − ₹499.
 */
function upgradeOffer(firstRound: boolean): BillingStatus["upgrade"] {
  const business = planById(BUSINESS_PLAN_ID, { first: firstRound });
  const general = planById(GENERAL_PLAN_ID, { all: true, first: firstRound });
  if (!business || !general) return null;
  const amount = Math.max(100, business.amount - general.amount);
  return { planId: business.id, amount, currency: business.currency, label: priceLabel(amount, business.currency), fullLabel: business.label };
}

/** The default plan's price (the yearly plan): its first-subscription price unless `first` is false. */
export function price(first = true): BillingStatus["price"] {
  const p = planById(DEFAULT_PLAN_ID, { all: true, first })!;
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
  tier: null,
  upgrade: null,
});

/** Each account's last real entry count (see entriesOf), per server instance. */
const counted = new Map<string, { at: number; n: number }>();
const RECOUNT_MS = 10 * 60_000;

/**
 * Entries that count toward the free plan: the counter, or the real number of entries when that
 * is higher (accounts from before the counter existed, sample data). The real count is reused
 * for 10 minutes instead of being run on every request; entries added meanwhile are in the
 * counter anyway, and the counter always wins when it is higher.
 */
async function entriesOf(userId: string, row: PlanRow): Promise<number> {
  if (row.trialEndedAt) return row.expensesAdded;
  let c = counted.get(userId);
  if (!c || Date.now() - c.at > RECOUNT_MS) {
    c = { at: Date.now(), n: await prisma.expense.count({ where: { userId } }) };
    if (counted.size > 10_000) counted.clear();
    counted.set(userId, c);
  }
  return Math.max(row.expensesAdded, c.n);
}

export async function getBilling(user: Pick<SessionUser, "id" | "isDemo" | "viaAdmin">, opts: { tier?: boolean } = {}): Promise<BillingStatus> {
  const p = price();
  if (!billingEnabled() || user.isDemo) return OFF(p);
  // The signed-in user's plan fields came with the session (no query); anyone else's are read.
  const row =
    planRowOf(user) ??
    (await prisma.user.findUnique({
      where: { id: user.id },
      select: { createdAt: true, paidUntil: true, trialEndedAt: true, expensesAdded: true },
    }));
  if (!row) return OFF(p);
  const entries = await entriesOf(user.id, row);
  const status = computeBilling({ createdAt: row.createdAt, entries, paidUntil: row.paidUntil, trialEndedAt: row.trialEndedAt }, p, undefined, plans());
  // Someone who has had a plan (or is locked) may have paid before: then the later prices apply,
  // and the plan running now is worked out. On the free plan: first-subscription prices, no query.
  if ((row.paidUntil || status.state === "locked") && opts.tier !== false) {
    const history = await paidHistory(user.id);
    if (!isFirstSubscription(history)) {
      status.plans = plans({ first: false });
      status.price = price(false);
    }
    if (status.state === "paid") {
      const now = Date.now();
      const running = history.filter((r) => r.periodStart && r.periodEnd && r.periodStart.getTime() <= now && r.periodEnd.getTime() > now);
      status.tier = running.length ? (running.some((r) => planById(r.plan, { all: true })?.tier === "business") ? "business" : "general") : null;
      // General users can move to Business at any time by paying the difference.
      if (status.tier === "general") {
        const since = Math.min(...running.map((r) => r.periodStart!.getTime()));
        status.upgrade = upgradeOffer(isFirstSubscription(history.filter((r) => r.periodStart && r.periodStart.getTime() < since)));
      }
    }
  }
  await recordFreeEnded(user.id, row, status, entries);
  // The admin looking inside an account is never blocked, but sees the real status.
  return status;
}

/** Remember that the free plan ended, so deleting entries can't restart it. */
async function recordFreeEnded(userId: string, row: PlanRow, status: BillingStatus, entries: number) {
  if (status.state !== "locked" || row.paidUntil || row.trialEndedAt || TRIAL_TEST_MODE) return;
  // Best effort: this also runs while a page is built, which must never fail because of it (it is simply redone next time).
  try {
    await prisma.user.update({ where: { id: userId }, data: { trialEndedAt: new Date(), expensesAdded: entries } });
    await audit({ userId, actor: "system", action: "billing.free_ended", summary: `Free plan ended (${entries} entries over ${status.daysUsed} days)` });
  } catch (e) {
    console.warn("[billing] couldn't record the end of the free plan; will retry", e);
  }
}

/**
 * getBilling(user, { tier: false }) for many accounts at once (the daily reminders): the same
 * answers, but the entry counts come from one grouped query instead of a query or two per account.
 */
export async function billingForMany(rows: (PlanRow & { id: string })[]): Promise<Map<string, BillingStatus>> {
  const p = price();
  const out = new Map<string, BillingStatus>();
  if (!billingEnabled()) {
    for (const r of rows) out.set(r.id, OFF(p));
    return out;
  }
  const toCount = rows.filter((r) => !r.trialEndedAt).map((r) => r.id);
  const counts = new Map<string, number>();
  for (let i = 0; i < toCount.length; i += 1000) {
    const groups = await prisma.expense.groupBy({ by: ["userId"], where: { userId: { in: toCount.slice(i, i + 1000) } }, _count: { _all: true } });
    for (const g of groups) if (g.userId) counts.set(g.userId, g._count._all);
  }
  const all = plans();
  for (const r of rows) {
    const entries = r.trialEndedAt ? r.expensesAdded : Math.max(r.expensesAdded, counts.get(r.id) ?? 0);
    const status = computeBilling({ createdAt: r.createdAt, entries, paidUntil: r.paidUntil, trialEndedAt: r.trialEndedAt }, p, undefined, all);
    await recordFreeEnded(r.id, r, status, entries);
    out.set(r.id, status);
  }
  return out;
}

/** API paths a locked account can still use: sign-in/out, account, paying, and downloading its own data. */
function allowedWhileLocked(method: string, path: string) {
  if (path.startsWith("/api/auth/") || path.startsWith("/api/billing") || path.startsWith("/api/demo")) return true;
  if (method === "GET" && (path === "/api/backup" || path === "/api/settings")) return true;
  // Encrypted accounts download their data by decrypting it in the browser.
  if (method === "GET" && (path === "/api/vault" || path === "/api/vault/data")) return true;
  return false;
}

/** Called for every signed-in API request. */
export async function assertCanUse(user: SessionUser, req: Request) {
  if (!billingEnabled() || user.isDemo || user.viaAdmin) return;
  const path = new URL(req.url).pathname;
  if (allowedWhileLocked(req.method, path)) return;
  const s = await getBilling(user, { tier: false });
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
  if (user.viaAdmin) throw new HttpError(409, "Only the account owner can pay. Use the plan buttons in /admin instead.");
  const s = await getBilling(user);
  // The plan at this person's price (first subscription, or the later price if they've paid before).
  const wanted = (typeof planId === "string" && planId) || DEFAULT_PLAN_ID;
  const p = s.plans.find((x) => x.id === wanted);
  if (!p) throw new HttpError(400, "That plan isn't available. Refresh the page and choose a plan.");
  // General → Business: pay only the difference, at any time.
  const upgrade = !!s.upgrade && s.upgrade.planId === p.id;
  if (!upgrade && !s.canPay) {
    throw new HttpError(409, s.tier === "business" ? "You're already on Totalio Business. You can renew once your plan ends." : "You're already subscribed. You can renew once your plan ends.");
  }
  const amount = upgrade ? s.upgrade!.amount : p.amount;
  const order = await razorpay<RzpOrder>("/orders", {
    method: "POST",
    body: { amount, currency: p.currency, receipt: `totalio_${Date.now()}`, notes: { userId: user.id, plan: p.id, upgrade: upgrade ? "yes" : "no" } },
  });
  await prisma.payment.create({ data: { userId: user.id, orderId: order.id, amount: order.amount, currency: order.currency, status: "created", plan: p.id, upgrade } });
  await audit({
    userId: user.id,
    action: "billing.checkout",
    entityId: order.id,
    summary: upgrade
      ? `Started an upgrade to Totalio Business: ${priceLabel(amount, p.currency)} for ${durationLabel(p.months)} from the payment day`
      : `Started a payment of ${p.label} for the ${p.name} plan (${durationLabel(p.months)})`,
  });
  const u = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { name: true, email: true } });
  return {
    keyId: env("RAZORPAY_KEY_ID"),
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    name: u.name,
    email: u.email,
    description: upgrade ? `Upgrade to Totalio Business · ${durationLabel(p.months)} from today` : `${p.name} plan · ${durationLabel(p.months)} of Totalio`,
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
  const userId = row.userId;
  if (!userId) {
    // The account was deleted before the payment arrived: keep the record (the money was received), no access to give.
    await prisma.payment.updateMany({ where: { id: row.id, status: { not: "paid" } }, data: { status: "paid", paymentId: payment.id, method: payment.method ?? null, paidAt: new Date() } });
    console.error(`[billing] payment ${payment.id} for order ${orderId} belongs to a deleted account`);
    return null;
  }
  return prisma.$transaction(async (tx) => {
    // Only one caller (browser or webhook) gets to apply it.
    const claimed = await tx.payment.updateMany({ where: { id: row.id, status: { not: "paid" } }, data: { status: "paid" } });
    if (!claimed.count) return (await tx.payment.findUnique({ where: { id: row.id } }))?.periodEnd ?? null;
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { paidUntil: true } });
    const now = new Date();
    const months = planById(row.plan, { all: true })?.months ?? 12;
    const { start, end, paidUntil } = accessPeriod(user.paidUntil, now, months, row.upgrade);
    await tx.payment.update({
      where: { id: row.id },
      data: { paymentId: payment.id, method: payment.method ?? null, paidAt: now, periodStart: start, periodEnd: end },
    });
    await tx.user.update({ where: { id: userId }, data: { paidUntil } });
    return paidUntil;
  }).then(async (end) => {
    forgetPlanLookups(userId);
    // Mobile app: confirm on the person's phones (after the response; never fails the payment).
    try {
      const { after } = await import("next/server");
      after(() => import("./push-alerts").then((m) => m.paymentPush(userId, end)));
    } catch {
      /* outside a request (scripts): skip the notification */
    }
    await audit({
      userId,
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
    plan: r.plan ?? DEFAULT_PLAN_ID,
    planName: planById(r.plan, { all: true })?.name ?? null,
    upgrade: r.upgrade,
    periodStart: iso(r.periodStart),
    periodEnd: iso(r.periodEnd),
    paidAt: iso(r.paidAt),
    createdAt: r.createdAt.toISOString(),
  }));
}

/** Paid periods still running (or not started yet) end now: what was used stays in the history. */
const endRunningPeriods = (userId: string, now: Date) => [
  prisma.payment.updateMany({ where: { userId, status: "paid", periodEnd: { gt: now }, periodStart: { gt: now } }, data: { periodStart: now, periodEnd: now } }),
  prisma.payment.updateMany({ where: { userId, status: "paid", periodEnd: { gt: now } }, data: { periodEnd: now } }),
];

/**
 * Admin: set the account's plan (e.g. paid another way). Clicking the plan it is
 * already on changes nothing (no extra year). Switching:
 * - to Business: a fresh 12 months from today (like a paid upgrade);
 * - to General from Business: the same end date, General from today;
 * - with no paid plan running: 12 months from today.
 * Moving to General turns end-to-end encryption off the next time the owner unlocks.
 */
export async function adminGrantYear(userId: string, planId: string = GENERAL_PLAN_ID) {
  const plan = planById(planId, { all: true });
  if (!plan) throw new HttpError(400, "Unknown plan.");
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { paidUntil: true } });
  if (!u) throw notFound("User");
  const now = new Date();
  const current = u.paidUntil && u.paidUntil > now ? await tierAt(userId, now) : null;
  if (current === plan.tier) {
    throw new HttpError(409, `This account is already on the ${plan.name} plan (until ${u.paidUntil!.toISOString().slice(0, 10)}).`);
  }
  const downgrade = current === "business" && plan.tier === "general";
  const end = downgrade ? u.paidUntil! : accessPeriod(null, now, plan.months, false).end;
  const upgrade = current === "general" && plan.tier === "business";
  await prisma.$transaction([
    ...endRunningPeriods(userId, now),
    prisma.payment.create({ data: { userId, provider: "admin", amount: 0, status: "paid", plan: plan.id, upgrade, paidAt: now, periodStart: now, periodEnd: end } }),
    prisma.user.update({ where: { id: userId }, data: { paidUntil: end } }),
  ]);
  forgetPlanLookups(userId);
  await audit({
    userId,
    actor: "admin",
    action: "admin.plan_grant",
    summary: `Admin ${current ? "switched the account" : "gave the account"} to the ${plan.name} plan; access until ${end.toISOString().slice(0, 10)}`,
  });
}

/** Admin: end paid access now. */
export async function adminEndPlan(userId: string) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { paidUntil: true } });
  if (!u) throw notFound("User");
  const now = new Date();
  if (!u.paidUntil || u.paidUntil <= now) throw new HttpError(409, "This account has no active paid plan.");
  await prisma.$transaction([...endRunningPeriods(userId, now), prisma.user.update({ where: { id: userId }, data: { paidUntil: now } })]);
  forgetPlanLookups(userId);
  await audit({ userId, actor: "admin", action: "admin.plan_end", summary: "Admin ended the paid plan" });
}
