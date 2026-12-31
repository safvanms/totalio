"use client";

import { createContext, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { BadgeCheck, CalendarClock, Check, ChevronDown, Crown, Download, Lock, ReceiptText, ShieldCheck, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DownloadMyDataButton } from "@/components/vault/vault-gate";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Checkbox, Skeleton } from "@/components/ui/primitives";
import { useUser } from "@/components/auth/user-context";
import { api, errorMessage } from "@/lib/api-client";
import { endingMessage, FREE_DAYS, FREE_ENTRIES, priceLabel, type BillingStatus, type PaymentRow } from "@/lib/billing";
import { BUSINESS_FEATURES, durationLabel, startingPrice } from "@/lib/plans";
import { trackBeginCheckout, trackPurchase } from "@/lib/tracking";
import { BusinessBadge } from "./business-badge";
import { cn } from "@/lib/utils";

/* Data ---------------------------------------------------------------- */

const BILLING_KEY = ["billing"] as const;
/** api() fires this when the server answers 402 (plan ended). */
export const BILLING_EVENT = "totalio:billing";

const InitialBilling = createContext<BillingStatus | null>(null);

/** Seeds the plan status rendered on the server, so a locked account never flashes the app. */
export function BillingProvider({ initial, children }: { initial: BillingStatus; children: React.ReactNode }) {
  const qc = useQueryClient();
  useEffect(() => {
    const refresh = () => qc.invalidateQueries({ queryKey: BILLING_KEY });
    window.addEventListener(BILLING_EVENT, refresh);
    return () => window.removeEventListener(BILLING_EVENT, refresh);
  }, [qc]);
  return <InitialBilling.Provider value={initial}>{children}</InitialBilling.Provider>;
}

export function useBilling() {
  const initial = useContext(InitialBilling);
  return useQuery({
    queryKey: BILLING_KEY,
    queryFn: () => api<{ billing: BillingStatus; payments: PaymentRow[] }>("/api/billing"),
    initialData: initial ? { billing: initial, payments: [] } : undefined,
    initialDataUpdatedAt: 0,
    // The server-rendered status has no payment history: fetch it once, then keep it.
    staleTime: (q) => (q.state.dataUpdatedAt === 0 ? 0 : Infinity),
    // A plan that is settled (paid and not ending soon, or payments off) needs no checks; otherwise once an hour.
    refetchInterval: (q) => {
      const b = q.state.data?.billing;
      return b && (b.state === "off" || (b.state === "paid" && !b.endingSoon)) ? false : 60 * 60_000;
    },
  });
}

/** The status, falling back to the server-rendered one. */
export function usePlan(): BillingStatus | null {
  return useBilling().data?.billing ?? null;
}

/**
 * Can this account use a paid feature (bank statement upload and future ones)?
 * "demo": never in the demo, which only shows the free features with sample data.
 * "upgrade": on the Free plan or locked, so it has to pay first.
 */
export function usePaidAccess(): "ok" | "demo" | "upgrade" {
  const user = useUser();
  const plan = usePlan();
  if (user.isDemo) return "demo";
  return plan?.state === "free" || plan?.state === "locked" ? "upgrade" : "ok";
}

/** True when the app must show the payment screen instead of its pages. */
export function useLocked(): boolean {
  const user = useUser();
  const plan = usePlan();
  return !!plan && plan.state === "locked" && !user.viaAdmin;
}

/* Razorpay Checkout ------------------------------------------------------ */

interface RazorpayCtor {
  new (opts: Record<string, unknown>): { open(): void; on(event: string, cb: (r: { error?: { description?: string } }) => void): void };
}

function loadCheckout(): Promise<RazorpayCtor> {
  const w = window as unknown as { Razorpay?: RazorpayCtor };
  if (w.Razorpay) return Promise.resolve(w.Razorpay);
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.async = true;
    s.onload = () => (w.Razorpay ? resolve(w.Razorpay) : reject(new Error("Razorpay didn't load.")));
    s.onerror = () => {
      s.remove();
      reject(new Error("Couldn't reach Razorpay. Check your connection and try again."));
    };
    document.body.appendChild(s);
  });
}

/** Opens Razorpay Checkout for a plan; resolves when the payment is verified, null if closed. */
async function payWithRazorpay(planId?: string): Promise<BillingStatus | null> {
  const [Razorpay, order] = await Promise.all([
    loadCheckout(),
    api<{ keyId: string; orderId: string; amount: number; currency: string; name: string; email: string; description?: string }>("/api/billing/order", {
      method: "POST",
      json: { plan: planId },
    }),
  ]);
  const conversion = { planId, planName: order.description, amountMinor: order.amount, currency: order.currency };
  return new Promise((resolve, reject) => {
    const rzp = new Razorpay({
      key: order.keyId,
      order_id: order.orderId,
      amount: order.amount,
      currency: order.currency,
      name: "Totalio",
      description: order.description ?? "Totalio plan",
      prefill: { name: order.name, email: order.email },
      theme: { color: "#6d28d9" },
      handler: async (r: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
        try {
          const res = await api<{ billing: BillingStatus }>("/api/billing/verify", { method: "POST", json: r });
          trackPurchase({ ...conversion, paymentId: r.razorpay_payment_id });
          resolve(res.billing);
        } catch (e) {
          reject(e);
        }
      },
      modal: { ondismiss: () => resolve(null), confirm_close: true },
    });
    // A failed attempt keeps Checkout open so the payer can try another method.
    rzp.on("payment.failed", (r) => toast.error(r.error?.description ?? "The payment failed. Try another method."));
    rzp.open();
    trackBeginCheckout({ ...conversion, orderId: order.orderId });
  });
}

export function PayButton({
  plan,
  className,
  size = "lg",
  children,
  onPaid,
  disabled,
  planId,
}: {
  plan: BillingStatus;
  /** Which plan to buy (default: the recommended one) */
  planId?: string;
  className?: string;
  size?: "default" | "lg" | "sm";
  children?: React.ReactNode;
  /** Called after a verified payment (e.g. to refresh a server-rendered page). */
  onPaid?: () => void;
  disabled?: boolean;
}) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const pay = async () => {
    setBusy(true);
    try {
      const billing = await payWithRazorpay(planId ?? plan.plans[0]?.id);
      if (billing) {
        await qc.invalidateQueries({ queryKey: BILLING_KEY });
        await qc.invalidateQueries();
        toast.success(
          billing.tier === "business"
            ? `Welcome to Totalio Business! Active until ${fmtDate(billing.paidUntil)}.`
            : `Payment received. Totalio is unlocked until ${fmtDate(billing.paidUntil)}.`,
        );
        onPaid?.();
      }
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button size={size} onClick={pay} loading={busy} disabled={disabled} className={className}>
      {!busy && <Crown />}
      {children ?? (plan.plans[0] ? `Pay ${plan.plans[0].label} for ${durationLabel(plan.plans[0].months)}` : `Pay ${plan.price.label}`)}
    </Button>
  );
}

const fmtDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—";

/* Payment screen (replaces every page while locked) ------------------------ */

const PERKS = ["Unlimited expenses and categories", "Cash in hand, formulas and reports", "13 months of history, export any time", "Every device, one account"];

export function Paywall({ plan }: { plan: BillingStatus }) {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center py-4 text-center sm:py-10">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 via-violet-500 to-violet-600 text-white shadow-glow">
        <Lock className="h-6 w-6" />
      </span>
      <h1 className="mt-5 text-balance text-2xl font-semibold tracking-tight sm:text-3xl">
        {plan.expired ? "Your Totalio plan has ended" : "Your free plan has ended"}
      </h1>
      <p className="mt-2 max-w-md text-balance text-sm text-muted-foreground sm:text-base">
        {plan.expired
          ? `Your access ended on ${fmtDate(plan.paidUntil)}. Renew to pick up right where you left off.`
          : `You've added ${plan.entries} entries over ${plan.daysUsed} days. Upgrade to keep going. Your data is safe and waiting.`}
      </p>

      <Card className="mt-6 w-full text-left">
        <CardContent className="p-5 sm:p-6">
          <ul className="space-y-2.5">
            {PERKS.map((p) => (
              <li key={p} className="flex items-center gap-2.5 text-sm">
                <Check className="h-4 w-4 shrink-0 text-success" />
                {p}
              </li>
            ))}
          </ul>
          <ChoosePlanAndPay plan={plan} className="mt-6" />
          <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5" /> Secure payment by Razorpay · UPI, cards, net banking and wallets
          </p>
          <p className="mt-1 text-center text-xs text-muted-foreground">
            One-time payment, no auto-renewal. Access starts the day you pay. Non-refundable ·{" "}
            <Link href="/refunds" className="underline underline-offset-2 hover:text-foreground">
              Refund policy
            </Link>{" "}
            ·{" "}
            <Link href="/terms" className="underline underline-offset-2 hover:text-foreground">
              Terms
            </Link>
          </p>
        </CardContent>
      </Card>

      {/* Encrypted accounts decrypt on this device to make the file. */}
      <DownloadMyDataButton className="mt-4 text-muted-foreground" />
    </div>
  );
}

/* "Ends soon" reminder (shown every time the app opens in the last 3 days) */

export function PlanBanner() {
  const user = useUser();
  const plan = usePlan();
  const [hidden, setHidden] = useState(true);
  const msg = plan ? endingMessage(plan) : null;
  const stamp = plan ? `${plan.state}:${plan.freeDaysLeft}:${plan.freeEntriesLeft}:${plan.paidDaysLeft}` : "";
  // Dismissing hides it until the app is opened again (or the countdown changes).
  useEffect(() => {
    let dismissed: string | null = null;
    try {
      dismissed = sessionStorage.getItem("totalio:plan-banner");
    } catch {
      /* storage blocked */
    }
    setHidden(dismissed === stamp);
  }, [stamp]);
  if (!plan || !msg || hidden || user.viaAdmin || user.isDemo) return null;
  const dismiss = () => {
    try {
      sessionStorage.setItem("totalio:plan-banner", stamp);
    } catch {
      /* ignore */
    }
    setHidden(true);
  };
  return (
    <div className="flex items-center gap-2 bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-[13px] font-medium text-white" role="status">
      <CalendarClock className="hidden h-4 w-4 shrink-0 sm:block" />
      <p className="min-w-0 flex-1 text-center sm:text-left">{msg}</p>
      {plan.canPay ? (
        <Link href="/pricing" className="shrink-0 rounded-md bg-white px-2.5 py-1 text-xs font-semibold text-violet-700 hover:bg-violet-50">
          {plan.state === "paid" ? "Renew" : "Upgrade"}
        </Link>
      ) : (
        <Link href="/settings?s=plan" className="shrink-0 rounded-md bg-white px-2.5 py-1 text-xs font-semibold text-violet-700 hover:bg-violet-50">
          Details
        </Link>
      )}
      <button type="button" onClick={dismiss} aria-label="Hide this reminder" className="shrink-0 rounded-md p-1 hover:bg-white/15">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

/* Settings → Plan ----------------------------------------------------------- */

function Meter({ value, max, label }: { value: number; max: number; label: string }) {
  const pct = Math.min(100, Math.round((value / max) * 100));
  return (
    <div>
      <div className="flex justify-between text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-medium tabular-nums">
          {Math.min(value, max)} / {max}
        </span>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.min(value, max)}>
        <div className={cn("h-full rounded-full", pct >= 85 ? "bg-warning" : "bg-primary")} style={{ width: `${Math.max(2, pct)}%` }} />
      </div>
    </div>
  );
}

export function PlanSection() {
  const user = useUser();
  const { data, isLoading } = useBilling();
  const plan = data?.billing;
  // The latest Razorpay payment (newest first); free years given by admin have no slip.
  const currentPayment = data?.payments.find((p) => p.provider !== "admin" && p.status === "paid" && p.paidAt);
  if (user.isDemo || plan?.state === "off") return null;
  return (
    <Card id="plan" className="scroll-mt-24 overflow-hidden">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary" /> Plan
        </CardTitle>
        <CardDescription>
          {plan?.state === "paid"
            ? "Thanks for supporting Totalio."
            : `Free for your first ${FREE_DAYS} days and ${FREE_ENTRIES} entries, then ${plan ? startingPrice(plan.plans) || `${plan.price.label} a year` : ""}.`}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {isLoading || !plan ? (
          <Skeleton className="h-20" />
        ) : plan.state === "paid" ? (
          <div className="flex items-start gap-3 rounded-lg border border-success/30 bg-success/5 p-3.5">
            <BadgeCheck className="mt-0.5 h-5 w-5 shrink-0 text-success" />
            <div className="min-w-0 text-sm">
              <p className="flex flex-wrap items-center gap-2 font-medium">
                {plan.tier === "business" ? "Totalio Business · active" : "General plan · active"}
                {plan.tier === "business" && <BusinessBadge />}
              </p>
              <p className="text-muted-foreground">
                Until {fmtDate(plan.paidUntil)} ({plan.paidDaysLeft} day{plan.paidDaysLeft === 1 ? "" : "s"} left)
              </p>
            </div>
          </div>
        ) : plan.state === "free" ? (
          <div className="space-y-3">
            <p className="text-sm">
              <span className="font-medium">Free plan.</span>{" "}
              <span className="text-muted-foreground">It ends once both are reached:</span>
            </p>
            <Meter value={plan.daysUsed} max={FREE_DAYS} label="Days used" />
            <Meter value={plan.entries} max={FREE_ENTRIES} label="Entries added" />
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{plan.expired ? "Your plan has ended." : "Your free plan has ended."}</p>
        )}

        {currentPayment && <PaymentSlip payment={currentPayment} />}

        {plan?.upgrade && <BusinessUpgrade plan={plan} />}

        {plan?.canPay && <ChoosePlanAndPay plan={plan} renew={plan.state === "paid"} />}

        {!!data?.payments.length && (
          <div>
            <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <ReceiptText className="h-3.5 w-3.5" /> Payments
            </p>
            <ul className="divide-y rounded-lg border text-sm">
              {data.payments.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-0.5 px-3 py-2">
                  <span className="font-medium">{p.provider === "admin" ? "Given by Totalio" : priceLabel(p.amount, p.currency)}</span>
                  <span className="text-xs text-muted-foreground">
                    {fmtDate(p.paidAt)} · covers {fmtDate(p.periodStart)} – {fmtDate(p.periodEnd)}
                    {p.paymentId ? ` · ${p.paymentId}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * General → Business upgrade: "Just ₹300 to upgrade to Totalio Business".
 * Business then runs 12 months from the payment day; nothing in the account changes or is lost.
 */
export function BusinessUpgrade({ plan, onPaid, className }: { plan: BillingStatus; onPaid?: () => void; className?: string }) {
  // Terms checkbox hidden for now (see TermsAgreement below the button).
  // const [agreed, setAgreed] = useState(true);
  const agreed = true;
  const up = plan.upgrade;
  if (!up) return null;
  return (
    <div className={cn("overflow-hidden rounded-2xl border border-primary/30 bg-gradient-to-br from-violet-600/10 via-indigo-500/5 to-transparent", className)}>
      <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start sm:p-5">
        <EncryptionShield className="mx-auto sm:mx-0" />
        <div className="min-w-0 flex-1 text-center sm:text-left">
          <p className="flex flex-wrap items-center justify-center gap-2 text-xs font-semibold uppercase tracking-wide text-primary sm:justify-start">
            <BusinessBadge /> Upgrade
          </p>
          <p className="mt-2 text-balance text-lg font-semibold tracking-tight sm:text-xl">
            Just {up.label} to upgrade to Totalio Business
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            You pay only the difference ({up.fullLabel} − your General plan). Business runs for 12 months from the day you upgrade, and everything you&apos;ve added
            stays exactly as it is.
          </p>
          <ul className="mt-3 grid gap-1.5 text-left text-sm sm:grid-cols-2">
            {BUSINESS_FEATURES.slice(1).map((f) => (
              <li key={f} className="flex gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                {f}
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="space-y-3 border-t bg-background/60 p-4 sm:p-5">
        <PayButton plan={plan} planId={up.planId} size="default" className="w-full" disabled={!agreed} onPaid={onPaid}>
          Upgrade for {up.label}
        </PayButton>
        {/* <TermsAgreement checked={agreed} onChange={setAgreed} /> */}
      </div>
    </div>
  );
}

/** Pricing page version: refreshes the server-rendered page after paying. */
export function PricingBusinessUpgrade({ plan, className }: { plan: BillingStatus; className?: string }) {
  const router = useRouter();
  return <BusinessUpgrade plan={plan} className={className} onPaid={() => router.refresh()} />;
}

/** The end-to-end encryption mark used on the Business plan. */
export function EncryptionShield({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "relative flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-600 to-indigo-600 text-white shadow-glow",
        className,
      )}
      aria-hidden
    >
      <ShieldCheck className="h-8 w-8" />
      <Lock className="absolute bottom-2 right-2 h-3.5 w-3.5 rounded-sm bg-white p-[2px] text-violet-700" />
    </span>
  );
}

/** The latest payment, with a detailed PDF receipt to download. */
function PaymentSlip({ payment: p }: { payment: PaymentRow }) {
  const user = useUser();
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      const { downloadPaymentSlip } = await import("@/lib/payment-slip");
      await downloadPaymentSlip(p, { name: user.name, email: user.email });
      toast.success("Payment slip downloaded");
    } catch (e) {
      toast.error(`Couldn't create the payment slip: ${errorMessage(e)}`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="rounded-xl border bg-muted/30 p-3.5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <ReceiptText className="h-4 w-4" />
          </span>
          <div className="min-w-0 text-sm">
            <p className="font-medium">
              Current payment · {priceLabel(p.amount, p.currency)}
              {p.planName ? <span className="font-normal text-muted-foreground"> · {p.planName} plan</span> : null}
            </p>
            <p className="text-xs text-muted-foreground">
              Paid {fmtDate(p.paidAt)}
              {p.method ? ` via ${p.method.toUpperCase()}` : ""} · covers {fmtDate(p.periodStart)} – {fmtDate(p.periodEnd)}
            </p>
            {p.paymentId && <p className="truncate font-mono text-[11px] text-muted-foreground">{p.paymentId}</p>}
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={download} loading={busy} className="shrink-0 self-start sm:self-auto">
          {!busy && <Download />} Download payment slip
        </Button>
      </div>
    </div>
  );
}

/** Pricing page: pay (early) for the yearly plan, then re-render the page as "subscribed". */
export function PricingPayButton({ plan, label, planId }: { plan: BillingStatus; label: string; planId?: string }) {
  const router = useRouter();
  // Terms checkbox hidden for now (see TermsAgreement below the button).
  // const [agreed, setAgreed] = useState(true);
  const agreed = true;
  return (
    <div className="space-y-3">
      <PayButton plan={plan} planId={planId} size="default" className="w-full h-auto min-h-12 whitespace-normal py-3 text-center leading-snug" onPaid={() => router.refresh()} disabled={!agreed}>
        {label}
      </PayButton>
      {/* <TermsAgreement checked={agreed} onChange={setAgreed} /> */}
    </div>
  );
}

/**
 * Plan choice (only when more than one plan is on sale), the terms checkbox
 * and the pay button. Used by the payment screen and Settings → Plan.
 */
export function ChoosePlanAndPay({ plan, renew = false, className }: { plan: BillingStatus; renew?: boolean; className?: string }) {
  const [agreed, setAgreed] = useState(true);
  // Default to the plan the account is on, so renewing never switches plans by accident.
  const [chosen, setChosen] = useState(plan.plans.find((x) => x.tier === (plan.tier ?? "general"))?.id ?? plan.plans[0]?.id);
  const p = plan.plans.find((x) => x.id === chosen) ?? plan.plans[0];
  // Plans start collapsed (name and price). Tapping one chooses it and opens its details; tapping it again closes them.
  const [expanded, setExpanded] = useState<string | null>(null);
  return (
    <div className={cn("space-y-3", className)}>
      {plan.plans.length > 1 ? (
        <div className="grid gap-2" role="radiogroup" aria-label="Choose a plan">
          {plan.plans.map((o) => {
            const on = o.id === p?.id;
            const open = expanded === o.id;
            return (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={on}
                aria-expanded={open}
                onClick={() => {
                  setChosen(o.id);
                  setExpanded(open ? null : o.id);
                }}
                className={cn("rounded-xl border p-3 text-left transition-colors hover:bg-accent", on && "border-primary bg-primary/5 ring-1 ring-primary")}
              >
                <span className="flex items-center justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span className={cn("flex h-4 w-4 shrink-0 items-center justify-center rounded-full border", on ? "border-primary" : "border-muted-foreground/40")} aria-hidden>
                      {on && <span className="h-2 w-2 rounded-full bg-primary" />}
                    </span>
                    <span className="truncate text-sm font-semibold">{o.name}</span>
                    {o.badge && <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">{o.badge}</span>}
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    <span>
                      <span className="text-lg font-semibold">{o.label}</span>
                      <span className="text-xs text-muted-foreground"> / {o.period}</span>
                    </span>
                    <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />
                  </span>
                </span>
                {open && (
                  <span className="mt-2 block border-t border-border/70 pt-2 pl-[26px]">
                    <span className="block text-xs text-muted-foreground">{o.tagline}</span>
                    {o.tier === "business" && (
                      <span className="mt-1 flex items-center gap-1 text-xs font-medium text-primary">
                        <ShieldCheck className="h-3.5 w-3.5 shrink-0" /> End-to-end encrypted: even Totalio can&apos;t see your data
                      </span>
                    )}
                    <span className="mt-2 block space-y-1.5">
                      {o.features.map((f) => (
                        <span key={f} className="flex items-start gap-2 text-xs">
                          <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
                          {f}
                        </span>
                      ))}
                    </span>
                  </span>
                )}
              </button>
            );
          })}
        </div>
      ) : p ? (
        <div className="flex items-baseline justify-between gap-3">
          <p className="font-semibold">
            Totalio · {p.name} <span className="font-normal text-muted-foreground">({durationLabel(p.months)})</span>
          </p>
          <p>
            <span className="text-2xl font-semibold tracking-tight">{p.label}</span>
            <span className="text-sm text-muted-foreground"> / {p.period}</span>
          </p>
        </div>
      ) : null}
      <PayButton plan={plan} planId={p?.id} size="default" className="w-full" disabled={!agreed}>
        {p ? `${renew ? "Renew" : "Pay"} ${p.label} for ${durationLabel(p.months)}` : undefined}
      </PayButton>
      <TermsAgreement checked={agreed} onChange={setAgreed} />
    </div>
  );
}

/** "I have read and agree to…" checkbox shown with the pay button. */
export function TermsAgreement({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-start gap-2.5 text-left">
      <Checkbox id="agree-terms" checked={checked} onCheckedChange={(v) => onChange(v === true)} className="mt-0.5" aria-describedby="agree-terms-help" />
      <label htmlFor="agree-terms" className="text-xs leading-5 text-muted-foreground">
        I have read and agree to the{" "}
        <Link href="/terms" target="_blank" className="font-medium text-primary hover:underline">
          Terms &amp; Conditions
        </Link>{" "}
        and the{" "}
        <Link href="/refunds" target="_blank" className="font-medium text-primary hover:underline">
          Refund &amp; Cancellation Policy
        </Link>
        , including that the plan is valid for the period shown and payments are non-refundable.
        {!checked && (
          <span id="agree-terms-help" className="mt-0.5 block text-[11px] text-muted-foreground/80">
            Tick the box to continue to payment.
          </span>
        )}
      </label>
    </div>
  );
}
