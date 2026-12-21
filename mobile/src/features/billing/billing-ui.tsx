import * as React from "react";
import { Pressable, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, Briefcase, Check, ChevronDown, Crown, Download, ExternalLink, Lock, ReceiptText, ShieldCheck, Sparkles } from "lucide-react-native";
import { FREE_DAYS, FREE_ENTRIES, priceLabel, type BillingStatus, type PaymentRow } from "@/lib/billing";
import { BUSINESS_FEATURES, durationLabel, startingPrice } from "@/lib/plans";
import { Button, Card, CardContent, CardDescription, CardHeader, Checkbox, Icon, Skeleton, Text, toast, type ButtonProps } from "~/components/ui";
import { BILLING_KEY, useBilling } from "~/hooks/use-billing";
import { api, errorMessage } from "~/lib/api";
import { PAYMENTS } from "~/lib/config";
import { cn } from "~/lib/utils";
import { useAuth } from "~/stores/auth-store";
import { openWebPage } from "~/features/auth/auth-shell";
import { fmtDate, openWebPricing, PAY_ON_WEB, payWithRazorpay } from "./checkout";
import { sharePaymentSlip } from "./payment-slip";

/* The website's components/billing/billing.tsx on the phone. */

export function BusinessBadge({ className, label = "Business" }: { className?: string; label?: string }) {
  return (
    <LinearGradient
      colors={["#7c3aed", "#4f46e5"]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 0 }}
      style={{ borderRadius: 999, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 2, alignSelf: "flex-start" }}
    >
      <Icon as={Briefcase} size={12} className="text-white" />
      <Text className={cn("text-[10px] font-semibold uppercase tracking-wide text-white", className)}>{label}</Text>
    </LinearGradient>
  );
}

/** The end-to-end encryption mark used on the Business plan. */
export function EncryptionShield({ size = 64 }: { size?: number }) {
  return (
    <LinearGradient colors={["#7c3aed", "#4f46e5"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: size, height: size, borderRadius: size * 0.25, alignItems: "center", justifyContent: "center" }}>
      <Icon as={ShieldCheck} size={size / 2} className="text-white" />
      <View className="absolute rounded-sm bg-white p-[2px]" style={{ right: size * 0.12, bottom: size * 0.12 }}>
        <Icon as={Lock} size={Math.max(10, size / 5.5)} className="text-violet-700" />
      </View>
    </LinearGradient>
  );
}

export function Feature({ children }: { children: React.ReactNode }) {
  return (
    <View className="flex-row gap-3">
      <View className="mt-0.5 h-5 w-5 items-center justify-center rounded-full bg-success/15">
        <Icon as={Check} size={12} strokeWidth={3} className="text-success" />
      </View>
      <Text className="flex-1 text-sm">{children}</Text>
    </View>
  );
}

/** A plan's features: the first few, with "See all" for the rest so cards stay short. */
export function FeatureList({ features, visible = 3 }: { features: readonly string[]; visible?: number }) {
  const [open, setOpen] = React.useState(false);
  const extra = features.length - visible;
  const shown = open ? features : features.slice(0, visible);
  return (
    <View className="mb-6">
      <View className="gap-3">
        {shown.map((f) => (
          <Feature key={f}>{f}</Feature>
        ))}
      </View>
      {extra > 0 && (
        <Pressable onPress={() => setOpen((o) => !o)} hitSlop={8} className="mt-4 flex-row items-center gap-1 self-start" accessibilityState={{ expanded: open }}>
          <Text className="text-sm font-medium text-primary">{open ? "Show less" : `See all ${features.length} features`}</Text>
          <Icon as={ChevronDown} size={16} className="text-primary" style={open ? { transform: [{ rotate: "180deg" }] } : undefined} />
        </Pressable>
      )}
    </View>
  );
}

/** Refreshes everything after a verified payment and says so. */
function usePaid() {
  const qc = useQueryClient();
  return async (billing: BillingStatus) => {
    await qc.invalidateQueries({ queryKey: BILLING_KEY });
    await qc.invalidateQueries();
    toast.success(
      billing.tier === "business"
        ? `Welcome to Totalio Business! Active until ${fmtDate(billing.paidUntil)}.`
        : `Payment received. Totalio is unlocked until ${fmtDate(billing.paidUntil)}.`,
    );
  };
}

export function PayButton({
  plan,
  planId,
  className,
  size = "lg",
  children,
  onPaid,
  disabled,
  variant,
}: {
  plan: BillingStatus;
  /** Which plan to buy (default: the recommended one) */
  planId?: string;
  className?: string;
  size?: ButtonProps["size"];
  children?: React.ReactNode;
  onPaid?: () => void;
  disabled?: boolean;
  variant?: ButtonProps["variant"];
}) {
  const qc = useQueryClient();
  const paid = usePaid();
  const [busy, setBusy] = React.useState(false);
  const pay = async () => {
    setBusy(true);
    try {
      if (PAY_ON_WEB) {
        // iOS builds that take payments on the website: pay there, then re-read the plan.
        const before = plan.paidUntil;
        await openWebPricing();
        const fresh = await qc.fetchQuery({ queryKey: BILLING_KEY, queryFn: () => api<{ billing: BillingStatus; payments: PaymentRow[] }>("/api/billing"), staleTime: 0 });
        if (fresh.billing.paidUntil && fresh.billing.paidUntil !== before) {
          await paid(fresh.billing);
          onPaid?.();
        }
        return;
      }
      const billing = await payWithRazorpay(planId ?? plan.plans[0]?.id);
      if (billing) {
        await paid(billing);
        onPaid?.();
      }
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const label = children ?? (plan.plans[0] ? `Pay ${plan.plans[0].label} for ${durationLabel(plan.plans[0].months)}` : `Pay ${plan.price.label}`);
  return (
    <Button size={size} variant={variant} onPress={pay} loading={busy} disabled={disabled} className={className} icon={busy ? undefined : PAY_ON_WEB ? ExternalLink : Crown}>
      {PAY_ON_WEB ? `${typeof label === "string" ? label : "Pay"} on totalio.in` : label}
    </Button>
  );
}

/** "I have read and agree to…" checkbox shown with the pay button. */
export function TermsAgreement({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <View className="flex-row items-start gap-2.5">
      <Checkbox checked={checked} onCheckedChange={onChange} className="mt-0.5" />
      <View className="flex-1">
        <Text className="text-xs leading-5 text-muted-foreground">
          I have read and agree to the{" "}
          <Text className="text-xs font-medium text-primary" onPress={() => openWebPage("/terms")}>
            Terms &amp; Conditions
          </Text>{" "}
          and the{" "}
          <Text className="text-xs font-medium text-primary" onPress={() => openWebPage("/refunds")}>
            Refund &amp; Cancellation Policy
          </Text>
          , including that the plan is valid for the period shown and payments are non-refundable.
        </Text>
        {!checked && <Text className="mt-0.5 text-[11px] text-muted-foreground/80">Tick the box to continue to payment.</Text>}
      </View>
    </View>
  );
}

/**
 * Plan choice (only when more than one plan is on sale), the terms checkbox
 * and the pay button. Used by the payment screen and Settings → Plan.
 */
export function ChoosePlanAndPay({ plan, renew = false, className, onPaid }: { plan: BillingStatus; renew?: boolean; className?: string; onPaid?: () => void }) {
  const [agreed, setAgreed] = React.useState(true);
  // Default to the plan the account is on, so renewing never switches plans by accident.
  const [chosen, setChosen] = React.useState(plan.plans.find((x) => x.tier === (plan.tier ?? "general"))?.id ?? plan.plans[0]?.id);
  const p = plan.plans.find((x) => x.id === chosen) ?? plan.plans[0];
  return (
    <View className={cn("gap-3", className)}>
      {plan.plans.length > 1 ? (
        <View className="gap-2" accessibilityRole="radiogroup" accessibilityLabel="Choose a plan">
          {plan.plans.map((o) => {
            const on = o.id === p?.id;
            return (
              <Pressable
                key={o.id}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                onPress={() => setChosen(o.id)}
                className={cn("flex-row items-center justify-between gap-3 rounded-xl border border-border p-3 active:bg-accent", on && "border-primary bg-primary/5")}
              >
                <View className="min-w-0 flex-1">
                  <View className="flex-row flex-wrap items-center gap-2">
                    <Text className="text-sm font-semibold">{o.name}</Text>
                    {o.badge ? (
                      <View className="rounded-full bg-primary/10 px-2 py-0.5">
                        <Text className="text-[11px] font-medium text-primary">{o.badge}</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text className="text-xs text-muted-foreground">{o.tagline}</Text>
                  {o.tier === "business" && (
                    <View className="mt-1 flex-row items-center gap-1">
                      <Icon as={ShieldCheck} size={14} className="text-primary" />
                      <Text className="flex-1 text-xs font-medium text-primary">End-to-end encrypted: even Totalio can&apos;t see your data</Text>
                    </View>
                  )}
                </View>
                <Text className="shrink-0 text-right">
                  <Text className="text-lg font-semibold">{o.label}</Text>
                  <Text className="text-xs text-muted-foreground"> / {o.period}</Text>
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : p ? (
        <View className="flex-row flex-wrap items-baseline justify-between gap-3">
          <Text className="font-semibold">
            Totalio · {p.name} <Text className="font-normal text-muted-foreground">({durationLabel(p.months)})</Text>
          </Text>
          <Text>
            <Text className="text-2xl font-semibold tracking-tight">{p.label}</Text>
            <Text className="text-sm text-muted-foreground"> / {p.period}</Text>
          </Text>
        </View>
      ) : null}
      <PayButton plan={plan} planId={p?.id} size="default" className="w-full" disabled={!agreed} onPaid={onPaid}>
        {p ? `${renew ? "Renew" : "Pay"} ${p.label} for ${durationLabel(p.months)}` : undefined}
      </PayButton>
      <TermsAgreement checked={agreed} onChange={setAgreed} />
    </View>
  );
}

/** General → Business: "Just ₹300 to upgrade to Totalio Business". */
export function BusinessUpgrade({ plan, onPaid, className }: { plan: BillingStatus; onPaid?: () => void; className?: string }) {
  const up = plan.upgrade;
  if (!up) return null;
  return (
    <View className={cn("overflow-hidden rounded-2xl border border-primary/30 bg-primary/5", className)}>
      <View className="items-center gap-4 p-4">
        <EncryptionShield />
        <View className="items-center">
          <View className="flex-row items-center gap-2">
            <BusinessBadge />
            <Text className="text-xs font-semibold uppercase tracking-wide text-primary">Upgrade</Text>
          </View>
          <Text className="mt-2 text-center text-lg font-semibold tracking-tight">Just {up.label} to upgrade to Totalio Business</Text>
          <Text className="mt-1 text-center text-sm text-muted-foreground">
            You pay only the difference ({up.fullLabel} − your General plan). Business runs for 12 months from the day you upgrade, and everything you&apos;ve added stays
            exactly as it is.
          </Text>
          <View className="mt-3 w-full gap-1.5">
            {BUSINESS_FEATURES.slice(1).map((f) => (
              <View key={f} className="flex-row gap-2">
                <Icon as={Check} size={16} className="mt-0.5 text-success" />
                <Text className="flex-1 text-sm">{f}</Text>
              </View>
            ))}
          </View>
        </View>
      </View>
      <View className="border-t border-border bg-background/60 p-4">
        <PayButton plan={plan} planId={up.planId} size="default" className="w-full" onPaid={onPaid}>
          Upgrade for {up.label}
        </PayButton>
      </View>
    </View>
  );
}

function Meter({ value, max, label }: { value: number; max: number; label: string }) {
  const pct = Math.min(100, Math.round((value / max) * 100));
  return (
    <View>
      <View className="flex-row justify-between">
        <Text className="text-xs text-muted-foreground">{label}</Text>
        <Text className="text-xs font-medium">
          {Math.min(value, max)} / {max}
        </Text>
      </View>
      <View
        className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted"
        accessibilityRole="progressbar"
        accessibilityLabel={label}
        accessibilityValue={{ min: 0, max, now: Math.min(value, max) }}
      >
        <View className={cn("h-full rounded-full", pct >= 85 ? "bg-warning" : "bg-primary")} style={{ width: `${Math.max(2, pct)}%` }} />
      </View>
    </View>
  );
}

/** The latest payment, with a detailed PDF receipt to save or share. */
function PaymentSlip({ payment: p }: { payment: PaymentRow }) {
  const user = useAuth((s) => s.user);
  const [busy, setBusy] = React.useState(false);
  const download = async () => {
    setBusy(true);
    try {
      await sharePaymentSlip(p, { name: user?.name ?? "", email: user?.email ?? "" });
    } catch (e) {
      toast.error(`Couldn't create the payment slip: ${errorMessage(e)}`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View className="gap-3 rounded-xl border border-border bg-muted/30 p-3.5">
      <View className="flex-row items-start gap-3">
        <View className="h-9 w-9 items-center justify-center rounded-lg bg-primary/10">
          <Icon as={ReceiptText} size={16} className="text-primary" />
        </View>
        <View className="min-w-0 flex-1">
          <Text className="text-sm font-medium">
            Current payment · {priceLabel(p.amount, p.currency)}
            {p.planName ? <Text className="text-sm text-muted-foreground"> · {p.planName} plan</Text> : null}
          </Text>
          <Text className="text-xs text-muted-foreground">
            Paid {fmtDate(p.paidAt)}
            {p.method ? ` via ${p.method.toUpperCase()}` : ""} · covers {fmtDate(p.periodStart)} – {fmtDate(p.periodEnd)}
          </Text>
          {p.paymentId ? (
            <Text numberOfLines={1} className="font-mono text-[11px] text-muted-foreground">
              {p.paymentId}
            </Text>
          ) : null}
        </View>
      </View>
      <Button variant="outline" size="sm" onPress={download} loading={busy} icon={busy ? undefined : Download} className="self-start">
        Download payment slip
      </Button>
    </View>
  );
}

/** Settings → Plan. */
export function PlanSection() {
  const user = useAuth((s) => s.user);
  const { data, isLoading } = useBilling();
  const plan = data?.billing;
  const currentPayment = data?.payments.find((p) => p.provider !== "admin" && p.status === "paid" && p.paidAt);
  if (user?.isDemo || plan?.state === "off") return null;
  return (
    <Card className="overflow-hidden">
      <CardHeader>
        <View className="flex-row items-center gap-2">
          <Icon as={Sparkles} size={16} className="text-primary" />
          <Text className="text-[15px] font-semibold tracking-tight">Plan</Text>
        </View>
        <CardDescription>
          {plan?.state === "paid"
            ? "Thanks for supporting Totalio."
            : !PAYMENTS
              ? `Free for your first ${FREE_DAYS} days and ${FREE_ENTRIES} entries.`
              : `Free for your first ${FREE_DAYS} days and ${FREE_ENTRIES} entries, then ${plan ? startingPrice(plan.plans) || `${plan.price.label} a year` : ""}.`}
        </CardDescription>
      </CardHeader>
      <CardContent className="gap-5">
        {isLoading || !plan ? (
          <Skeleton className="h-20" />
        ) : plan.state === "paid" ? (
          <View className="flex-row items-start gap-3 rounded-lg border border-success/30 bg-success/5 p-3.5">
            <Icon as={BadgeCheck} size={20} className="mt-0.5 text-success" />
            <View className="min-w-0 flex-1 gap-0.5">
              <View className="flex-row flex-wrap items-center gap-2">
                <Text className="text-sm font-medium">{plan.tier === "business" ? "Totalio Business · active" : "General plan · active"}</Text>
                {plan.tier === "business" && <BusinessBadge />}
              </View>
              <Text className="text-sm text-muted-foreground">
                Until {fmtDate(plan.paidUntil)} ({plan.paidDaysLeft} day{plan.paidDaysLeft === 1 ? "" : "s"} left)
              </Text>
            </View>
          </View>
        ) : plan.state === "free" ? (
          <View className="gap-3">
            <Text className="text-sm">
              <Text className="text-sm font-medium">Free plan.</Text> <Text className="text-sm text-muted-foreground">It ends once both are reached:</Text>
            </Text>
            <Meter value={plan.daysUsed} max={FREE_DAYS} label="Days used" />
            <Meter value={plan.entries} max={FREE_ENTRIES} label="Entries added" />
          </View>
        ) : (
          <Text className="text-sm text-muted-foreground">{plan.expired ? "Your plan has ended." : "Your free plan has ended."}</Text>
        )}

        {currentPayment && <PaymentSlip payment={currentPayment} />}
        {plan?.upgrade && <BusinessUpgrade plan={plan} />}
        {plan?.canPay && <ChoosePlanAndPay plan={plan} renew={plan.state === "paid"} />}

        {!!data?.payments.length && (
          <View>
            <View className="mb-2 flex-row items-center gap-1.5">
              <Icon as={ReceiptText} size={14} className="text-muted-foreground" />
              <Text className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Payments</Text>
            </View>
            <View className="rounded-lg border border-border">
              {data.payments.map((p, i) => (
                <View key={p.id} className={cn("gap-0.5 px-3 py-2", i > 0 && "border-t border-border")}>
                  <Text className="text-sm font-medium">{p.provider === "admin" ? "Given by Totalio" : priceLabel(p.amount, p.currency)}</Text>
                  <Text className="text-xs text-muted-foreground">
                    {fmtDate(p.paidAt)} · covers {fmtDate(p.periodStart)} – {fmtDate(p.periodEnd)}
                    {p.paymentId ? ` · ${p.paymentId}` : ""}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        )}
      </CardContent>
    </Card>
  );
}

/** A small "Secure payment by Razorpay" line + one-time/non-refundable note, as under every pay button on the website. */
export function PaymentFinePrint() {
  if (!PAYMENTS) return null;
  return (
    <View className="mt-3 gap-1">
      <View className="flex-row items-center justify-center gap-1.5">
        <Icon as={ShieldCheck} size={14} className="text-muted-foreground" />
        <Text className="text-center text-xs text-muted-foreground">Secure payment by Razorpay · UPI, cards, net banking and wallets</Text>
      </View>
      <Text className="text-center text-xs text-muted-foreground">
        One-time payment, no auto-renewal. Access starts the day you pay. Non-refundable ·{" "}
        <Text className="text-xs text-muted-foreground underline" onPress={() => openWebPage("/refunds")}>
          Refund policy
        </Text>{" "}
        ·{" "}
        <Text className="text-xs text-muted-foreground underline" onPress={() => openWebPage("/terms")}>
          Terms
        </Text>
      </Text>
    </View>
  );
}

