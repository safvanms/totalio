import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCheck, CalendarClock, Check, ReceiptText, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/primitives";
import { PricingPayButton } from "@/components/billing/billing";
import { getCurrentUser } from "@/lib/server/auth";
import { billingEnabled, getBilling, plans as getPlans } from "@/lib/server/billing";
import { FREE_DAYS, FREE_ENTRIES, type BillingStatus } from "@/lib/billing";
import { CORE_FEATURES, durationLabel, type PlanOffer } from "@/lib/plans";
import { SITE } from "@/lib/site";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Pricing",
  description: "Totalio pricing: start free, then one simple plan with unlimited expenses and categories, cash and bank balances, charts and reports. No auto-renewal.",
  alternates: { canonical: "/pricing" },
};
export const dynamic = "force-dynamic";

const FEATURES = CORE_FEATURES;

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
  return (
    <div className="mx-auto max-w-3xl">
      <div className="text-center">
        <h1 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">Simple pricing</h1>
        <p className="mx-auto mt-3 max-w-xl text-balance text-muted-foreground">
          {offers.length > 1 ? "Choose the plan that suits you." : `One plan with everything in ${SITE.name}.`} Pay once, no auto-renewal, no hidden charges.
        </p>
      </div>

      {/* One card per plan; the grid grows as plans are added */}
      <div
        className={cn(
          "mx-auto mt-10 grid gap-5",
          cards <= 1 && "max-w-md",
          cards === 2 && "max-w-3xl md:grid-cols-2",
          cards >= 3 && "max-w-5xl md:grid-cols-2 lg:grid-cols-3",
        )}
      >
        {hasFree && (
          <Card className="flex flex-col">
            {/* Column layout so the button sits at the bottom, level with the yearly plan's */}
            <CardContent className="flex flex-1 flex-col p-6 sm:p-7">
              <div className="flex items-center justify-between gap-3">
                <p className="font-semibold">Free</p>
                {onFree && <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">Your current plan</span>}
              </div>
              <p className="mt-2">
                <span className="text-4xl font-semibold tracking-tight">₹0</span>
              </p>
              <p className="mb-6 mt-3 text-sm text-muted-foreground">
                Try everything free for your first {FREE_DAYS} days and {FREE_ENTRIES} expense entries. When both are reached, choose a paid plan to keep using {SITE.name}.
              </p>
              {onFree ? (
                <p className="mt-auto rounded-lg bg-muted/60 px-3 py-2.5 text-center text-xs text-muted-foreground">
                  {usable.freeDaysLeft > 0 || usable.freeEntriesLeft > 0
                    ? `${usable.daysUsed} of ${FREE_DAYS} days used · ${Math.min(usable.entries, FREE_ENTRIES)} of ${FREE_ENTRIES} entries added`
                    : "Your free plan is ending"}
                </p>
              ) : user ? (
                <Button asChild variant="outline" className="mt-auto w-full border-primary">
                  <Link href="/dashboard">Open {SITE.name}</Link>
                </Button>
              ) : (
                <Button asChild variant="outline" className="mt-auto w-full border-primary">
                  <Link href="/signup">Start free</Link>
                </Button>
              )}
            </CardContent>
          </Card>
        )}
        {offers.map((o) => (
          <PlanCard key={o.id} offer={o} plan={usable} onFree={onFree} signedIn={!!user} />
        ))}
      </div>

      <div className="mx-auto mt-12 max-w-2xl space-y-5 text-sm leading-6 text-muted-foreground">
        <p>
          <strong className="text-foreground">How it works.</strong> Payments are processed securely by Razorpay (UPI, cards, net banking and wallets). Your plan starts
          immediately after payment and lasts for the period shown on it (the yearly plan: a full year, {SITE.planDays} days, from the payment date). It does not renew
          automatically; you can renew in the last 3 days of your plan, and the new period starts when the current one ends.
        </p>
        <p>
          <strong className="text-foreground">Refunds.</strong> To keep the price this low, payments are non-refundable. Please try everything on the free plan before
          you pay. Duplicate or failed payments are always returned. See the{" "}
          <Link href="/refunds" className="font-medium text-primary hover:underline">
            refund &amp; cancellation policy
          </Link>
          .
        </p>
        {/* <p>
          <strong className="text-foreground">Questions?</strong>{" "}
          <Link href="/contact" className="font-medium text-primary hover:underline">
            Contact us
          </Link>
          .
        </p> */}
      </div>
    </div>
  );
}

/** One paid plan: price, what's included, and the way to get it. */
function PlanCard({ offer, plan, onFree, signedIn }: { offer: PlanOffer; plan: BillingStatus | null; onFree: boolean; signedIn: boolean }) {
  return (
    <Card className={cn("flex flex-col", offer.highlight && "border-primary/40 shadow-glow")}>
      <CardContent className="flex flex-1 flex-col p-6 sm:p-7">
        <div className="flex items-center justify-between gap-3">
          <p className="font-semibold">{offer.name}</p>
          <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">{offer.badge ?? offer.tagline}</span>
        </div>
        <p className="mt-3">
          <span className="text-4xl font-semibold tracking-tight">{offer.label}</span>
          <span className="text-muted-foreground"> / {offer.period}</span>
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          {durationLabel(offer.months)} of access per payment. Price in Indian Rupees (INR), inclusive of all charges.
        </p>
        <ul className="mb-6 mt-5 space-y-2.5">
          {offer.features.map((f) => (
            <li key={f} className="flex gap-2.5 text-sm">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" />
              {f}
            </li>
          ))}
        </ul>
        <div className="mt-auto">
          {plan?.canPay ? (
            // Signed in: pay right here (early, or to unlock), then this page turns into "You're subscribed".
            <PricingPayButton
              plan={plan}
              planId={offer.id}
              label={onFree ? `Upgrade now · ${offer.label}` : `Pay ${offer.label} for ${durationLabel(offer.months)}`}
            />
          ) : signedIn ? (
            <Button asChild className="w-full">
              <Link href="/dashboard">Open {SITE.name}</Link>
            </Button>
          ) : (
            <Button asChild className="w-full">
              <Link href="/signup">Get started</Link>
            </Button>
          )}
          {onFree && <p className="mt-2 text-center text-xs text-muted-foreground">Starts today and runs for {durationLabel(offer.months)} from the payment date.</p>}
        </div>
      </CardContent>
    </Card>
  );
}

/** Shown instead of the price cards once the signed-in person has paid. */
function Subscribed({ plan }: { plan: BillingStatus }) {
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
              <p className="font-semibold">Paid plan</p>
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
            {FEATURES.map((f) => (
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
                <PricingPayButton plan={plan} label={`Renew for ${plan.price.label}`} />
              </div>
            </div>
          ) : (
            <p className="mt-6 rounded-lg bg-muted/50 px-3 py-2.5 text-center text-xs text-muted-foreground">
              No auto-renewal. We&apos;ll remind you in the app 3 days before your plan ends.
            </p>
          )}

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
