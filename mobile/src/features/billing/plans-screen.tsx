import * as React from "react";
import { View } from "react-native";
import { Redirect, router } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { BadgeCheck, CalendarClock, Check, CreditCard, ReceiptText, RefreshCw, ShieldCheck, Sparkles, TrendingUp, type LucideIcon } from "lucide-react-native";
import { FREE_DAYS, FREE_ENTRIES, type BillingStatus } from "@/lib/billing";
import { BUSINESS_FEATURES, BUSINESS_PLAN_ID, CORE_FEATURES, durationLabel, GENERAL_PLAN_ID, type PlanOffer } from "@/lib/plans";
import { SITE } from "@/lib/site";
import { Button, Card, CardContent, Icon, Skeleton, Text } from "~/components/ui";
import { Screen } from "~/components/layout/screen";
import { ErrorState } from "~/components/shared/common";
import { useBilling } from "~/hooks/use-billing";
import { useAuth } from "~/stores/auth-store";
import { PAYMENTS } from "~/lib/config";
import { cn } from "~/lib/utils";
import { openWebPage } from "~/features/auth/auth-shell";
import { fmtDate } from "./checkout";
import { BusinessBadge, BusinessUpgrade, EncryptionShield, Feature, FeatureList, PayButton } from "./billing-ui";

/* The website's /pricing page for a signed-in person (app/(legal)/pricing/page.tsx). */

export function PlansScreen() {
  const user = useAuth((s) => s.user);
  const { data, isLoading, error, refetch } = useBilling();
  const plan = data?.billing ?? null;
  const usable = plan && plan.state !== "off" && !user?.isDemo ? plan : null;

  // Store builds without payments have no pricing page: show the plan in Settings instead.
  if (!PAYMENTS) return <Redirect href="/settings?s=plan" />;
  if (isLoading) {
    return (
      <Screen tabs={false}>
        <Skeleton className="mx-auto h-8 w-2/3" />
        <Skeleton className="mt-8 h-80 rounded-2xl" />
      </Screen>
    );
  }
  if (error && !plan) {
    return (
      <Screen tabs={false}>
        <ErrorState error={error} onRetry={() => void refetch()} />
      </Screen>
    );
  }
  if (usable?.state === "paid") return <Subscribed plan={usable} />;

  const offers = plan?.plans ?? [];
  const hasFree = FREE_DAYS > 0 || FREE_ENTRIES > 0;
  const onFree = usable?.state === "free";
  return (
    <Screen tabs={false}>
      <View className="items-center">
        <View className="flex-row items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-3 py-1">
          <Icon as={Sparkles} size={14} className="text-primary" />
          <Text className="text-xs font-medium text-primary">Pricing</Text>
        </View>
        <Text accessibilityRole="header" className="mt-4 text-center text-3xl font-semibold tracking-tight">
          Simple, honest pricing
        </Text>
        <Text className="mt-3 max-w-xl text-center text-muted-foreground">
          {offers.length > 1 ? "Choose the plan that suits you." : `One plan with everything in ${SITE.name}.`} Pay once, no auto-renewal, no hidden charges.
        </Text>
        <View className="mt-5 flex-row flex-wrap justify-center gap-x-5 gap-y-2">
          {(
            [
              [RefreshCw, "No auto-renewal"],
              [CreditCard, "UPI, cards & net banking"],
              [ShieldCheck, "Secure payments by Razorpay"],
            ] as const
          ).map(([I, t]) => (
            <View key={t} className="flex-row items-center gap-1.5">
              <Icon as={I} size={16} className="text-primary" />
              <Text className="text-xs text-muted-foreground">{t}</Text>
            </View>
          ))}
        </View>
      </View>

      {user?.isDemo ? (
        <View className="mt-8 rounded-xl border border-border bg-muted/40 p-4">
          <Text className="text-center text-sm text-muted-foreground">The demo is free. Exit the demo to upgrade your own account.</Text>
        </View>
      ) : null}

      <View className="mt-10 gap-11">
        {hasFree && (
          <View className="rounded-2xl border border-border bg-card/60 p-6">
            <View className="flex-row items-start justify-between gap-3">
              <View>
                <Text className="text-lg font-semibold">Free</Text>
                <Text className="mt-0.5 text-sm text-muted-foreground">Try it before you pay</Text>
              </View>
              {onFree && (
                <View className="rounded-full bg-muted px-2.5 py-1">
                  <Text className="text-xs font-medium text-muted-foreground">Current plan</Text>
                </View>
              )}
            </View>
            <Price label="₹0" period={`${FREE_DAYS} days`} />
            <Text className="mt-2 text-xs text-muted-foreground">No card needed. Nothing is charged automatically.</Text>
            <View className="my-6 h-px bg-border/70" />
            <View className="mb-8 gap-3">
              {[`${FREE_DAYS} days or ${FREE_ENTRIES} expense entries`, "Every General feature to try", "Your data stays when you upgrade"].map((f) => (
                <Feature key={f}>{f}</Feature>
              ))}
            </View>
            {onFree ? (
              <View className="rounded-lg bg-muted/60 px-3 py-2.5">
                <Text className="text-center text-xs text-muted-foreground">
                  {usable.freeDaysLeft > 0 || usable.freeEntriesLeft > 0
                    ? `${usable.daysUsed} of ${FREE_DAYS} days used · ${Math.min(usable.entries, FREE_ENTRIES)} of ${FREE_ENTRIES} entries added`
                    : "Your free plan is ending"}
                </Text>
              </View>
            ) : (
              <Button variant="outline" size="lg" className="w-full" onPress={() => router.replace("/dashboard")}>
                Back to Totalio
              </Button>
            )}
          </View>
        )}
        {offers.map((o) => (
          <PlanCard key={o.id} offer={o} plan={usable} onFree={onFree} />
        ))}
      </View>

      <View className="mt-14 gap-4">
        <InfoCard icon={CalendarClock} title="How it works">
          Payments are processed securely by Razorpay (UPI, cards, net banking and wallets). Your plan starts immediately and lasts for the period shown (the yearly plan:{" "}
          {SITE.planDays} days from the payment date). It never renews automatically; you can renew in the last 3 days, and the new period starts when the current one ends.
        </InfoCard>
        <InfoCard icon={TrendingUp} title="Upgrading to Business">
          On the General plan you can upgrade to Totalio Business at any time by paying only the difference. Business then runs for 12 months from the day you upgrade, and all
          your data stays exactly as it is.
        </InfoCard>
        <InfoCard icon={ReceiptText} title="Refunds">
          To keep the price this low, payments are non-refundable. Please try everything on the free plan before you pay. Duplicate or failed payments are always returned. See
          the{" "}
          <Text className="text-sm font-medium text-primary" onPress={() => openWebPage("/refunds")}>
            refund &amp; cancellation policy
          </Text>
          .
        </InfoCard>
      </View>
    </Screen>
  );
}

function Price({ label, period }: { label: string; period: string }) {
  return (
    <Text className="mt-6">
      <Text className="text-5xl font-semibold tracking-tight">{label}</Text>
      <Text className="text-sm text-muted-foreground"> / {period}</Text>
    </Text>
  );
}

function InfoCard({ icon, title, children }: { icon: LucideIcon; title: string; children: React.ReactNode }) {
  return (
    <View className="rounded-2xl border border-border bg-card/40 p-5">
      <View className="h-9 w-9 items-center justify-center rounded-xl bg-primary/10">
        <Icon as={icon} size={18} className="text-primary" />
      </View>
      <Text className="mt-4 font-semibold">{title}</Text>
      <Text className="mt-1.5 text-sm leading-6 text-muted-foreground">{children}</Text>
    </View>
  );
}

/** One paid plan: price, what's included, and the way to get it. */
function PlanCard({ offer, plan, onFree }: { offer: PlanOffer; plan: BillingStatus | null; onFree: boolean }) {
  const business = offer.tier === "business";
  const popular = offer.highlight && !business;
  const inner = (
    <View className={cn("rounded-2xl bg-card p-6", !business && "border border-border", popular && "border-primary/50")}>
      <Text className="text-lg font-semibold">{business ? "Totalio Business" : offer.name}</Text>
      <Text className="mt-0.5 text-sm text-muted-foreground">{offer.tagline}</Text>
      <Price label={offer.label} period={offer.period} />
      <Text className="mt-2 text-xs text-muted-foreground">{durationLabel(offer.months)} of access per payment · INR, all charges included</Text>
      {business && (
        <View className="mt-5 flex-row items-start gap-3 rounded-xl border border-primary/25 bg-primary/5 p-3.5">
          <EncryptionShield size={40} />
          <Text className="min-w-0 flex-1 text-xs leading-relaxed text-muted-foreground">
            <Text className="text-sm font-semibold text-foreground">Your data, only yours{"\n"}</Text>
            Encrypted on your device with your own passphrase before it reaches us. <Text className="text-xs font-semibold text-foreground">Even Totalio cannot see it.</Text>
          </Text>
        </View>
      )}
      <View className="my-6 h-px bg-border/70" />
      <FeatureList features={offer.features} />
      {plan?.canPay ? (
        <PayButton plan={plan} planId={offer.id} size="lg" className="w-full">
          {onFree ? `Upgrade now · ${offer.label}` : `Pay ${offer.label} for ${durationLabel(offer.months)}`}
        </PayButton>
      ) : (
        <Button size="lg" className="w-full" onPress={() => router.replace("/dashboard")}>
          Back to Totalio
        </Button>
      )}
      {onFree && <Text className="mt-2 text-center text-xs text-muted-foreground">Starts today and runs for {durationLabel(offer.months)} from the payment date.</Text>}
    </View>
  );
  return (
    <View>
      {(popular || business) && (
        <View className="absolute -top-3 z-10 w-full items-center">
          <View className={cn("flex-row items-center gap-1 rounded-full px-3 py-1", business ? "bg-violet-600" : "bg-primary")}>
            <Icon as={business ? ShieldCheck : Sparkles} size={14} className="text-white" />
            <Text className="text-xs font-semibold text-white">{business ? "End-to-end encrypted" : "Most popular"}</Text>
          </View>
        </View>
      )}
      {business ? (
        <LinearGradient colors={["#8b5cf6", "#6366f1", "#d946ef"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 16, padding: 1 }}>
          {inner}
        </LinearGradient>
      ) : (
        inner
      )}
    </View>
  );
}

/** Shown instead of the price cards once the person has paid. */
function Subscribed({ plan }: { plan: BillingStatus }) {
  const business = plan.tier === "business";
  const features = business ? BUSINESS_FEATURES : CORE_FEATURES;
  const renewOffer = plan.plans.find((o) => o.id === (business ? BUSINESS_PLAN_ID : GENERAL_PLAN_ID));
  const total = 365;
  const used = Math.min(total, Math.max(0, total - plan.paidDaysLeft));
  return (
    <Screen tabs={false}>
      <View className="items-center">
        <LinearGradient colors={["#6366f1", "#8b5cf6", "#7c3aed"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 56, height: 56, borderRadius: 16, alignItems: "center", justifyContent: "center" }}>
          <Icon as={BadgeCheck} size={28} className="text-white" />
        </LinearGradient>
        <Text accessibilityRole="header" className="mt-5 text-center text-3xl font-semibold tracking-tight">
          You&apos;re subscribed
        </Text>
        <Text className="mt-3 max-w-md text-center text-muted-foreground">
          Thanks for supporting {SITE.name}. Everything is unlocked for you until {fmtDate(plan.paidUntil, "long")}.
        </Text>
      </View>

      <Card className="mt-8 border-primary/40">
        <CardContent className="p-5">
          <View className="flex-row flex-wrap items-center justify-between gap-3">
            <View className="flex-row items-center gap-2.5">
              <Icon as={Sparkles} size={20} className="text-primary" />
              <Text className="font-semibold">{business ? "Totalio Business" : "General plan"}</Text>
              {business && <BusinessBadge />}
            </View>
            <View className="rounded-full bg-success/10 px-2.5 py-0.5">
              <Text className="text-xs font-medium text-success">Active</Text>
            </View>
          </View>
          <View className="mt-5 flex-row gap-3">
            <View className="flex-1 rounded-lg bg-muted/50 p-3.5">
              <View className="flex-row items-center gap-1.5">
                <Icon as={CalendarClock} size={14} className="text-muted-foreground" />
                <Text className="text-xs text-muted-foreground">Active until</Text>
              </View>
              <Text className="mt-1 font-semibold">{fmtDate(plan.paidUntil, "long")}</Text>
            </View>
            <View className="flex-1 rounded-lg bg-muted/50 p-3.5">
              <Text className="text-xs text-muted-foreground">Days left</Text>
              <Text className="mt-1 font-semibold">
                {plan.paidDaysLeft} day{plan.paidDaysLeft === 1 ? "" : "s"}
              </Text>
            </View>
          </View>
          <View className="mt-3 h-2 overflow-hidden rounded-full bg-muted">
            <View className="h-full rounded-full bg-primary" style={{ width: `${Math.max(2, (used / total) * 100)}%` }} />
          </View>
          <Text className="mt-6 text-sm font-medium">Included in your plan</Text>
          <View className="mt-3 gap-2.5">
            {features.map((f) => (
              <View key={f} className="flex-row gap-2.5">
                <Icon as={Check} size={16} className="mt-0.5 text-success" />
                <Text className="flex-1 text-sm">{f}</Text>
              </View>
            ))}
          </View>
          {plan.endingSoon && plan.canPay ? (
            <View className="mt-6 rounded-lg border border-warning/40 bg-warning/5 p-4">
              <Text className="text-sm font-medium">Your plan ends soon</Text>
              <Text className="mt-0.5 text-xs text-muted-foreground">Renew now; the new year starts when the current one ends, so you lose nothing.</Text>
              <PayButton plan={plan} planId={renewOffer?.id} size="default" className="mt-3 w-full">
                {`Renew for ${renewOffer?.label ?? plan.price.label}`}
              </PayButton>
            </View>
          ) : (
            <View className="mt-6 rounded-lg bg-muted/50 px-3 py-2.5">
              <Text className="text-center text-xs text-muted-foreground">No auto-renewal. We&apos;ll remind you in the app 3 days before your plan ends.</Text>
            </View>
          )}
          {plan.upgrade && <BusinessUpgrade plan={plan} className="mt-6" />}
          <View className="mt-6 flex-row gap-2">
            <Button className="flex-1" onPress={() => router.replace("/dashboard")}>
              {`Open ${SITE.name}`}
            </Button>
            <Button variant="outline" className="flex-1" icon={ReceiptText} onPress={() => router.push("/settings?s=plan")}>
              Payments
            </Button>
          </View>
        </CardContent>
      </Card>
    </Screen>
  );
}
