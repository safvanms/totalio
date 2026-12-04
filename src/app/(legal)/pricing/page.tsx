import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BadgeCheck, CalendarClock, Check, CreditCard, ReceiptText, RefreshCw, ShieldCheck, Sparkles, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/primitives";
import { EncryptionShield, PricingBusinessUpgrade, PricingPayButton } from "@/components/billing/billing";
import { BusinessBadge } from "@/components/billing/business-badge";
import { getCurrentUser } from "@/lib/server/auth";
import { billingEnabled, getBilling, plans as getPlans } from "@/lib/server/billing";
import { FREE_DAYS, FREE_ENTRIES, type BillingStatus } from "@/lib/billing";
import { BUSINESS_FEATURES, BUSINESS_PLAN_ID, CORE_FEATURES, durationLabel, GENERAL_PLAN_ID, type PlanOffer } from "@/lib/plans";
import { SITE } from "@/lib/site";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Pricing",
  description:
    "Totalio pricing: start free, then General for personal finance, or Totalio Business with end-to-end encryption, invoices, payroll, profit & loss and cash flow. No auto-renewal.",
  alternates: { canonical: "/pricing" },
};
export const dynamic = "force-dynamic";

const fmtDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "—";

export default async function PricingPage() {
  const offers = getPlans();
  const hasFree = FREE_DAYS > 0 || FREE_ENTRIES > 0;
  const cards = offers.length + (hasFree ? 1 : 0);
  const user = await getCurrentUser();
  // The signed-in person's plan (null when signed out, or when payments aren't set up / demo).
  const plan: BillingStatus | null = user && billingEnabled() ? await getBilling(user) : null;
  const usable = plan && plan.state !== "off" ? plan : null;

  if (usable?.state === "paid") return <Subscribed plan={usable} />;

  const onFree = usable?.state === "free";
  // With an odd number of cards, the last one spans both columns on tablets so no gap is left.
  const spanLast = cards % 2 === 1 && cards > 1;
  return (
    <div className="relative">
      {/* Soft violet glow behind the heading */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 -top-24 -z-10 mx-auto h-72 max-w-3xl rounded-full bg-primary/20 opacity-60 blur-3xl"
      />

      <div className="text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
          <Sparkles className="h-3.5 w-3.5" /> Pricing
        </span>
        <h1 className="mt-4 text-balance text-3xl font-semibold tracking-tight sm:text-5xl">Simple, honest pricing</h1>
        <p className="mx-auto mt-4 max-w-xl text-balance text-muted-foreground sm:text-lg">
          {offers.length > 1 ? "Choose the plan that suits you." : `One plan with everything in ${SITE.name}.`} Pay once, no auto-renewal, no hidden charges.
        </p>
        <ul className="mx-auto mt-6 flex max-w-2xl flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-muted-foreground sm:text-sm">
          <li className="inline-flex items-center gap-1.5">
            <RefreshCw className="h-4 w-4 text-primary" /> No auto-renewal
          </li>
          <li className="inline-flex items-center gap-1.5">
            <CreditCard className="h-4 w-4 text-primary" /> UPI, cards &amp; net banking
          </li>
          <li className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-primary" /> Secure payments by Razorpay
          </li>
        </ul>
      </div>

      {/* One card per plan; the grid grows as plans are added */}
      <div
        className={cn(
          "mx-auto mt-12 grid items-stretch gap-[44px] sm:mt-14 md:gap-6",
          cards <= 1 && "max-w-md",
          cards === 2 && "max-w-3xl md:grid-cols-2",
          cards >= 3 && "md:grid-cols-2 xl:-mx-16 xl:grid-cols-3 2xl:-mx-24",
        )}
      >
        {hasFree && (
          <div className="flex flex-col rounded-2xl border bg-card/60 p-6 transition-colors hover:border-foreground/20 sm:p-7">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-lg font-semibold">Free</p>
                <p className="mt-0.5 text-sm text-muted-foreground">Try it before you pay</p>
              </div>
              {onFree && <span className="shrink-0 rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">Current plan</span>}
            </div>
            <Price label="₹0" period={`${FREE_DAYS} days`} />
            <p className="mt-2 text-xs text-muted-foreground">No card needed. Nothing is charged automatically.</p>
            <hr className="my-6 border-border/70" />
            <ul className="mb-8 space-y-3">
              {[`${FREE_DAYS} days or ${FREE_ENTRIES} expense entries`, "Every General feature to try", "Your data stays when you upgrade"].map((f) => (
                <Feature key={f}>{f}</Feature>
              ))}
            </ul>
            <div className="mt-auto">
              {onFree ? (
                <p className="rounded-lg bg-muted/60 px-3 py-2.5 text-center text-xs text-muted-foreground">
                  {usable.freeDaysLeft > 0 || usable.freeEntriesLeft > 0
                    ? `${usable.daysUsed} of ${FREE_DAYS} days used · ${Math.min(usable.entries, FREE_ENTRIES)} of ${FREE_ENTRIES} entries added`
                    : "Your free plan is ending"}
                </p>
              ) : (
                <Button asChild variant="outline" size="lg" className="w-full h-auto min-h-12 whitespace-normal py-3 text-center leading-snug">
                  <Link href={user ? "/dashboard" : "/signup"}>Get Started with Free Plan</Link>
                </Button>
              )}
            </div>
          </div>
        )}
        {offers.map((o, i) => (
          <PlanCard
            key={o.id}
            offer={o}
            plan={usable}
            onFree={onFree}
            signedIn={!!user}
            wide={spanLast && i === offers.length - 1}
          />
        ))}
      </div>

      <div className="mt-16 grid gap-4 text-sm leading-6 text-muted-foreground sm:mt-20 lg:grid-cols-3 xl:-mx-16 2xl:-mx-24">
        <InfoCard icon={CalendarClock} title="How it works">
          Payments are processed securely by Razorpay (UPI, cards, net banking and wallets). Your plan starts immediately and lasts for the period shown (the yearly
          plan: {SITE.planDays} days from the payment date). It never renews automatically; you can renew in the last 3 days, and the new period starts when the
          current one ends.
        </InfoCard>
        <InfoCard icon={TrendingUp} title="Upgrading to Business">
          On the General plan you can upgrade to Totalio Business at any time by paying only the difference. Business then runs for 12 months from the day you
          upgrade, and all your data stays exactly as it is.
        </InfoCard>
        <InfoCard icon={ReceiptText} title="Refunds">
          To keep the price this low, payments are non-refundable. Please try everything on the free plan before you pay. Duplicate or failed payments are always
          returned. See the{" "}
          <Link href="/refunds" className="font-medium text-primary hover:underline">
            refund &amp; cancellation policy
          </Link>
          .
        </InfoCard>
      </div>
    </div>
  );
}

function Price({ label, period }: { label: string; period: string }) {
  return (
    <p className="mt-6 flex items-baseline gap-1.5">
      <span className="text-5xl font-semibold tracking-tight">{label}</span>
      <span className="text-sm text-muted-foreground">/ {period}</span>
    </p>
  );
}

function Feature({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex gap-3 text-sm">
      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-success/15 text-success">
        <Check className="h-3 w-3" strokeWidth={3} />
      </span>
      <span>{children}</span>
    </li>
  );
}

function InfoCard({ icon: Icon, title, children }: { icon: React.ComponentType<{ className?: string }>; title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border bg-card/40 p-5 sm:p-6">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
        <Icon className="h-[18px] w-[18px]" />
      </span>
      <p className="mt-4 font-semibold text-foreground">{title}</p>
      <p className="mt-1.5">{children}</p>
    </div>
  );
}

/** One paid plan: price, what's included, and the way to get it. */
function PlanCard({
  offer,
  plan,
  onFree,
  signedIn,
  wide,
}: {
  offer: PlanOffer;
  plan: BillingStatus | null;
  onFree: boolean;
  signedIn: boolean;
  wide?: boolean;
}) {
  const business = offer.tier === "business";
  const popular = offer.highlight && !business;
  return (
    // Business gets a gradient border: a 1px gradient frame around the card.
    <div
      className={cn(
        "relative flex rounded-2xl",
        wide && "md:col-span-2 xl:col-span-1",
        business ? "bg-gradient-to-br from-violet-500 via-indigo-500 to-fuchsia-500 p-px shadow-[0_20px_60px_-20px_rgba(124,50,249,0.55)]" : "",
      )}
    >
      {(popular || business) && (
        <span
          className={cn(
            "absolute -top-3 left-1/2 z-10 inline-flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold shadow-md",
            business ? "bg-gradient-to-r from-violet-600 to-indigo-600 text-white" : "bg-primary text-primary-foreground",
          )}
        >
          {business ? (
            <>
              <ShieldCheck className="h-3.5 w-3.5" /> End-to-end encrypted
            </>
          ) : (
            <>
              <Sparkles className="h-3.5 w-3.5" /> Most popular
            </>
          )}
        </span>
      )}
      <div
        className={cn(
          "relative flex flex-1 flex-col overflow-hidden rounded-2xl p-6 sm:p-7",
          business ? "bg-card" : "border bg-card",
          popular && "border-primary/50 shadow-glow",
        )}
      >
        {business && (
          <div aria-hidden className="pointer-events-none absolute -right-20 -top-20 h-56 w-56 rounded-full bg-primary/25 blur-3xl" />
        )}
        <div className="relative flex flex-1 flex-col">
          <div>
            <div>
              <p className="text-lg font-semibold">{business ? "Totalio Business" : offer.name}</p>
              <p className="mt-0.5 text-sm text-muted-foreground">{offer.tagline}</p>
            </div>
          </div>
          <Price label={offer.label} period={offer.period} />
          <p className="mt-2 text-xs text-muted-foreground">
            {durationLabel(offer.months)} of access per payment · INR, all charges included
          </p>

          {business && (
            <div className="mt-5 flex items-start gap-3 rounded-xl border border-primary/25 bg-primary/5 p-3.5">
              <EncryptionShield className="h-10 w-10 rounded-xl [&>svg:first-child]:h-5 [&>svg:first-child]:w-5 [&>svg:last-child]:bottom-0.5 [&>svg:last-child]:right-0.5 [&>svg:last-child]:h-3 [&>svg:last-child]:w-3" />
              <p className="min-w-0 text-xs leading-relaxed text-muted-foreground">
                <span className="mb-0.5 block text-sm font-semibold text-foreground">Your data, only yours</span>
                Encrypted on your device with your own passphrase before it reaches us. <strong className="text-foreground">Even Totalio cannot see it.</strong>
              </p>
            </div>
          )}

          <hr className="my-6 border-border/70" />
          <ul className={cn("mb-8 grid gap-3", wide && "md:grid-cols-2 md:gap-x-8 xl:grid-cols-1")}>
            {offer.features.map((f) => (
              <Feature key={f}>{f}</Feature>
            ))}
          </ul>

          <div className={cn("mt-auto", wide && "md:mx-auto md:w-full md:max-w-md xl:max-w-none")}>
            {plan?.canPay ? (
              // Signed in: pay right here (early, or to unlock), then this page turns into "You're subscribed".
              <PricingPayButton
                plan={plan}
                planId={offer.id}
                label={onFree ? `Upgrade now · ${offer.label}` : `Pay ${offer.label} for ${durationLabel(offer.months)}`}
              />
            ) : (
              <Button
                asChild
                size="lg"
                className={cn("group w-full h-auto min-h-12 whitespace-normal py-3 text-center leading-snug", business && "bg-gradient-to-r from-violet-600 to-indigo-600 text-white hover:opacity-95")}
              >
                <Link href={signedIn ? "/dashboard" : "/signup"}>
                  Get Started with {offer.name} Plan
                  <ArrowRight className="transition-transform group-hover:translate-x-0.5" />
                </Link>
              </Button>
            )}
            {onFree && <p className="mt-2 text-center text-xs text-muted-foreground">Starts today and runs for {durationLabel(offer.months)} from the payment date.</p>}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Shown instead of the price cards once the signed-in person has paid. */
function Subscribed({ plan }: { plan: BillingStatus }) {
  const business = plan.tier === "business";
  const features = business ? BUSINESS_FEATURES : CORE_FEATURES;
  const renewOffer = getPlans().find((o) => o.id === (business ? BUSINESS_PLAN_ID : GENERAL_PLAN_ID));
  const total = 365;
  const used = Math.min(total, Math.max(0, total - plan.paidDaysLeft));
  return (
    <div className="mx-auto max-w-2xl">
      <div className="text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 via-violet-500 to-violet-600 text-white shadow-glow">
          <BadgeCheck className="h-7 w-7" />
        </span>
        <h1 className="mt-5 text-balance text-3xl font-semibold tracking-tight sm:text-4xl">You&apos;re subscribed</h1>
        <p className="mx-auto mt-3 max-w-md text-balance text-muted-foreground">
          Thanks for supporting {SITE.name}. Everything is unlocked for you until {fmtDate(plan.paidUntil)}.
        </p>
      </div>

      <Card className="mt-10 border-primary/40 shadow-glow">
        <CardContent className="p-6 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Sparkles className="h-5 w-5 text-primary" />
              <p className="font-semibold">{business ? "Totalio Business" : "General plan"}</p>
              {business && <BusinessBadge />}
            </div>
            <span className="rounded-full bg-success/10 px-2.5 py-0.5 text-xs font-medium text-success">Active</span>
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg bg-muted/50 p-3.5">
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <CalendarClock className="h-3.5 w-3.5" /> Active until
              </p>
              <p className="mt-1 font-semibold">{fmtDate(plan.paidUntil)}</p>
            </div>
            <div className="rounded-lg bg-muted/50 p-3.5">
              <p className="text-xs text-muted-foreground">Days left</p>
              <p className="mt-1 font-semibold">
                {plan.paidDaysLeft} day{plan.paidDaysLeft === 1 ? "" : "s"}
              </p>
            </div>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
            <div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(2, (used / total) * 100)}%` }} />
          </div>

          <p className="mt-6 text-sm font-medium">Included in your plan</p>
          <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
            {features.map((f) => (
              <li key={f} className="flex gap-2.5 text-sm">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                {f}
              </li>
            ))}
          </ul>

          {plan.endingSoon && plan.canPay ? (
            <div className="mt-6 rounded-lg border border-warning/40 bg-warning/5 p-4">
              <p className="text-sm font-medium">Your plan ends soon</p>
              <p className="mt-0.5 text-xs text-muted-foreground">Renew now; the new year starts when the current one ends, so you lose nothing.</p>
              <div className="mt-3">
                <PricingPayButton plan={plan} planId={renewOffer?.id} label={`Renew for ${renewOffer?.label ?? plan.price.label}`} />
              </div>
            </div>
          ) : (
            <p className="mt-6 rounded-lg bg-muted/50 px-3 py-2.5 text-center text-xs text-muted-foreground">
              No auto-renewal. We&apos;ll remind you in the app 3 days before your plan ends.
            </p>
          )}

          {plan.upgrade && <PricingBusinessUpgrade plan={plan} className="mt-6" />}

          <div className="mt-6 flex flex-wrap gap-2">
            <Button asChild className="flex-1">
              <Link href="/dashboard">Open {SITE.name}</Link>
            </Button>
            <Button asChild variant="outline" className="flex-1">
              <Link href="/settings#plan">
                <ReceiptText /> Payments &amp; receipts
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
