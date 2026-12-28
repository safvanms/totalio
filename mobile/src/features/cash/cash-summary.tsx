import * as React from "react";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Defs, LinearGradient as SvgGradient, Path, Stop } from "react-native-svg";
import { AlertTriangle, ArrowDown, ArrowDownLeft, ArrowUp, ArrowUpRight, Banknote, CalendarClock, Plus, Wallet } from "lucide-react-native";
import { Card, Glass, Icon, Skeleton, Text } from "~/components/ui";
import { useCash, useExpensePoints, useSavings } from "~/hooks/use-data";
import { useFormat, useSettings } from "~/hooks/use-settings";
import { perDayAfterSavings, savingsSummary } from "@/lib/savings";
import { useDialogs } from "~/stores/dialog-store";
import { cn, pluralize } from "~/lib/utils";
import { activeCashWindow, cashBalanceSeries, cashPosition, type CashPosition, type CashSeriesPoint } from "@/lib/cash";
import { todayKey } from "@/lib/dates";
import { Meter } from "./kit";

/**
 * Cash in hand on a day (today by default), with the expenses of its period.
 * For a past day it's the period that covered that day, as it stands now.
 */
export function useCashPosition(asOf?: string) {
  const cash = useCash();
  const now = todayKey();
  const today = asOf && asOf < now ? asOf : now;
  const entries = React.useMemo(() => cash.data ?? [], [cash.data]);
  const cashWindow = React.useMemo(() => activeCashWindow(entries, today), [entries, today]);
  const pts = useExpensePoints({ from: cashWindow?.from ?? null, to: cashWindow?.to ?? null }, { enabled: !!cashWindow });
  const points = React.useMemo(() => (cashWindow ? (pts.data ?? []) : []), [cashWindow, pts.data]);
  const position: CashPosition = React.useMemo(() => cashPosition(entries, points, today), [entries, points, today]);
  const series = React.useMemo(() => cashBalanceSeries(position, points, today), [position, points, today]);
  return {
    asOf: today,
    position,
    series,
    entries,
    /** Expenses of the active period (for the per-account balances) */
    points,
    loading: cash.isLoading || (!!cashWindow && pts.isLoading),
    error: cash.error ?? pts.error,
    refetch: () => void Promise.all([cash.refetch(), pts.refetch()]),
  };
}

export function titleOf(p: Extract<CashPosition, { state: "active" }>) {
  const names = [...new Set(p.entries.map((e) => e.title))];
  return names.length <= 2 ? names.join(" + ") : `${names[0]} + ${names.length - 1} more`;
}

const toneOf = (p: Extract<CashPosition, { state: "active" }>) => (p.overspent > 0 ? "bg-destructive" : p.spentShare >= 0.85 ? "bg-warning" : "bg-emerald-500");

/** Small smooth line chart of the daily balance (the website's Sparkline). */
export function Sparkline({ values, color = "#ffffff", muted = false, width = 112, height = 48 }: { values: number[]; color?: string; muted?: boolean; width?: number; height?: number }) {
  const id = React.useId().replace(/:/g, "");
  if (values.length < 2) return null;
  const w = 200;
  const h = 80;
  const pad = 4;
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const pts = values.map((v, i) => [pad + (i / (values.length - 1)) * (w - pad * 2), pad + (1 - (v - min) / span) * (h - pad * 2)]);
  const f = (n: number) => n.toFixed(1);
  let line = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i - 1] ?? pts[i];
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[i + 1];
    const [x3, y3] = pts[i + 2] ?? pts[i + 1];
    const t = 6;
    line += ` C${f(x1 + (x2 - x0) / t)} ${f(y1 + (y2 - y0) / t)} ${f(x2 - (x3 - x1) / t)} ${f(y2 - (y3 - y1) / t)} ${f(x2)} ${f(y2)}`;
  }
  const area = `${line} L${f(pts[pts.length - 1][0])} ${h} L${f(pts[0][0])} ${h} Z`;
  return (
    <Svg width={width} height={height} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Defs>
        <SvgGradient id={`spark-${id}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={color} stopOpacity={muted ? 0.12 : 0.22} />
          <Stop offset="1" stopColor={color} stopOpacity={0} />
        </SvgGradient>
      </Defs>
      <Path d={area} fill={`url(#spark-${id})`} />
      <Path d={line} fill="none" stroke={color} strokeOpacity={muted ? 0.5 : 0.75} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/**
 * "Total Balance" card. `compact` is the dashboard's gradient card (amount, sparkline,
 * % left and a Details link); otherwise the full card with the period line.
 */
export function CashInHandCard({
  position,
  loading,
  className,
  showDetails = true,
  asOf,
  compact = false,
  series,
}: {
  position: CashPosition;
  loading?: boolean;
  className?: string;
  showDetails?: boolean;
  asOf?: string;
  compact?: boolean;
  series?: CashSeriesPoint[];
}) {
  const { money, date } = useFormat();
  const past = !!asOf && asOf < todayKey();

  if (compact) {
    const amount = position.state === "active" ? position.cashInHand : null;
    const leftShare = position.state === "active" ? Math.round((1 - position.spentShare) * 100) : null;
    const healthy = position.state !== "active" || (position.overspent === 0 && (leftShare ?? 0) >= 50);
    const toneColor = healthy ? "#86efac" : "#fca5a5";
    return (
      <LinearGradient
        colors={["#4338ca", "#7c3aed", "#8b5cf6"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ borderRadius: 16, overflow: "hidden", shadowColor: "#7c3aed", shadowOpacity: 0.25, shadowRadius: 16, elevation: 6 }}
      >
        <View className={cn("gap-2 px-4 py-3.5", className)}>
          <View className="absolute -right-16 -top-20 h-56 w-56 rounded-full bg-white/10" />
          <View className="flex-row items-center justify-between gap-3">
            <View className="min-w-0 flex-1">
              <Text numberOfLines={1} className="text-[13px] font-medium text-white/85">
                Total Balance
                {past ? <Text className="text-[13px] text-white/70"> · as of {date(asOf!)}</Text> : null}
              </Text>
              <View className="mt-2">
                {loading ? (
                  <Skeleton className="h-8 w-36 bg-white/20" />
                ) : amount === null ? (
                  <Text className="text-xl font-semibold tracking-tight text-white/80">Nothing added</Text>
                ) : (
                  <Text numberOfLines={1} adjustsFontSizeToFit className="text-[28px] font-bold leading-none tracking-tight text-white">
                    {money(amount)}
                  </Text>
                )}
              </View>
            </View>
            <Sparkline values={series && series.length > 1 ? series.map((s) => s.total) : [3, 5, 4, 7, 6, 9, 7, 11, 10, 13]} muted={!series || series.length < 2} color={toneColor} />
          </View>
          <View className="flex-row items-center justify-between gap-3 pt-2.5">
            {leftShare !== null && !loading ? (
              <View className="min-w-0 flex-row items-center gap-1">
                <Icon as={position.state === "active" && position.overspent > 0 ? ArrowDown : ArrowUp} size={14} color={toneColor} />
                <Text numberOfLines={1} className="text-[13px] font-medium" style={{ color: toneColor }}>
                  {position.state === "active" && position.overspent > 0 ? `${money(position.overspent)} overspent` : `${leftShare}% left`}
                </Text>
              </View>
            ) : (
              <View />
            )}
            <Pressable hitSlop={10} onPress={() => router.push("/cash")} accessibilityRole="link">
              <Text className="text-xs font-semibold text-white">Details</Text>
            </Pressable>
          </View>
        </View>
      </LinearGradient>
    );
  }

  const head = (
    <View className="min-w-0 flex-row items-center gap-2.5">
      <View className="h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/10">
        <Icon as={Banknote} size={16} className="text-emerald-600 dark:text-emerald-400" />
      </View>
      <Text numberOfLines={1} className="flex-1 text-xs font-medium text-muted-foreground">
        Total Balance{past ? ` · as of ${date(asOf!)}` : ""}
      </Text>
    </View>
  );

  if (loading) {
    return (
      <Card className={cn("p-3.5", className)}>
        {head}
        <Skeleton className="mt-3 h-7 w-40" />
        <Skeleton className="mt-3 h-2 w-full" />
        <Skeleton className="mt-2.5 h-3 w-2/3" />
      </Card>
    );
  }

  if (position.state !== "active") {
    const upcoming = position.state === "inactive" ? position.upcoming : null;
    return (
      <Card className={cn("p-3.5", className)}>
        {head}
        <Text className="mt-2 text-lg font-semibold tracking-tight text-muted-foreground">Nothing added</Text>
        <Text className="mt-1 text-[11px] text-muted-foreground">
          {past
            ? "No money was added for this period."
            : upcoming
              ? `${upcoming.title} (${money(upcoming.amount)}) starts on ${date(upcoming.startDate)}.`
              : position.state === "inactive"
                ? "No money added for the current period. Add your salary or any income to track what's left to spend."
                : "Add your salary or any income to see how much you have left to spend."}
        </Text>
      </Card>
    );
  }

  const p = position;
  return (
    <Card className={cn("p-3.5", className)}>
      {head}
      <View className="mt-2 flex-row flex-wrap items-baseline gap-x-2">
        <Text className={cn("text-2xl font-semibold tracking-tight", p.cashInHand === 0 && "text-muted-foreground")}>{money(p.cashInHand)}</Text>
        <Text className="text-xs text-muted-foreground">
          left of {money(p.added)} · {money(p.spent)} spent
          {p.saved > 0 ? ` · ${money(p.saved)} saved` : ""}
        </Text>
      </View>
      <Meter className="mt-3" label="Share of cash spent" pct={Math.max(2, p.spentShare * 100)} fillClassName={toneOf(p)} />
      <View className="mt-2 flex-row flex-wrap items-center gap-x-1.5">
        <Icon as={CalendarClock} size={14} className="text-muted-foreground" />
        <Text className="text-[11px] font-medium">{titleOf(p)}</Text>
        <Text className="text-[11px] text-muted-foreground">
          · {date(p.from)} – {date(p.to)} ·{" "}
          {past && p.to <= asOf! ? "period ended" : past ? "in progress" : p.daysLeft <= 1 ? "last day" : `${pluralize(p.daysLeft, "day")} left`}
        </Text>
        {showDetails ? (
          <Pressable className="ml-auto" hitSlop={8} onPress={() => router.push("/cash")}>
            <Text className="text-[11px] font-medium text-primary">Details</Text>
          </Pressable>
        ) : null}
      </View>
    </Card>
  );
}

/** Shown only when spending exceeds the cash added for the period. */
export function OverspentCard({ position, className }: { position: CashPosition; className?: string }) {
  const { money } = useFormat();
  if (position.state !== "active" || position.overspent <= 0) return null;
  return (
    <Card className={cn("border-destructive/30 bg-destructive/5 p-3.5", className)} accessibilityRole="summary">
      <View className="flex-row items-start justify-between gap-2">
        <Text className="text-xs font-medium text-destructive">Overspent</Text>
        <View className="h-8 w-8 items-center justify-center rounded-lg bg-destructive/10">
          <Icon as={AlertTriangle} size={16} className="text-destructive" />
        </View>
      </View>
      <Text className="mt-1 text-xl font-semibold tracking-tight text-destructive">{money(position.overspent)}</Text>
      <Text className="mt-0.5 text-[11px] text-muted-foreground">spent beyond the {money(position.added)} added for this period</Text>
    </Card>
  );
}

/**
 * Account tab: the total left across every account, centred on a light glass card
 * with a green wallet tab on its top edge, Add money, and a pill with how much of
 * what was added is spent and left (the website's CashAmountCard).
 */
export function CashAmountCard({ position, loading, className }: { position: CashPosition; loading?: boolean; className?: string }) {
  const { money } = useFormat();
  const openCash = useDialogs((s) => s.openCash);
  const p = position.state === "active" ? position : null;
  const pct = p ? Math.min(100, Math.round(p.spentShare * 100)) : 0;
  return (
    <View className={cn("mt-6", className)} style={{ borderRadius: 24, shadowColor: "#105e40", shadowOpacity: 0.16, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 3 }}>
      <View style={{ borderRadius: 24, overflow: "hidden" }}>
        {/* Soft green in two corners, frosted by the glass */}
        <View pointerEvents="none" className="absolute -left-12 -top-12 h-36 w-36 rounded-full bg-emerald-300/60 dark:bg-emerald-500/25" />
        <View pointerEvents="none" className="absolute -bottom-12 -right-10 h-36 w-36 rounded-full bg-emerald-300/60 dark:bg-emerald-500/25" />
        <Glass radius={24} blur style={{ borderRadius: 24 }}>
          <View className="items-center px-4 pb-4 pt-14">
            <View className="flex-row items-center gap-3">
              <LinearGradient colors={["transparent", "rgba(100,116,139,0.35)"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ height: 1, width: 40 }} />
              <Text className="text-sm font-medium text-muted-foreground">Total Balance</Text>
              <LinearGradient colors={["rgba(100,116,139,0.35)", "transparent"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ height: 1, width: 40 }} />
            </View>
            {loading ? (
              <Skeleton className="mt-2 h-10 w-44" />
            ) : p ? (
              <Text numberOfLines={1} adjustsFontSizeToFit className={cn("mt-1 text-[36px] font-bold tracking-tight text-emerald-800 dark:text-emerald-400", p.cashInHand < 0 && "text-destructive dark:text-destructive")}>
                {money(p.cashInHand)}
              </Text>
            ) : (
              <Text className="mt-1 text-2xl font-semibold tracking-tight text-muted-foreground">Nothing added</Text>
            )}
            {loading ? (
              <Skeleton className="mt-3 h-10 w-64 rounded-full" />
            ) : p ? (
              <View
                accessibilityRole="progressbar"
                accessibilityLabel="Share of cash spent"
                accessibilityValue={{ min: 0, max: 100, now: pct }}
                className="mt-3 w-full max-w-[304px] flex-row items-center rounded-full border border-white/70 bg-violet-100/70 py-1.5 dark:border-white/10 dark:bg-white/[0.06]"
              >
                <View className="flex-1 flex-row items-center justify-center gap-2">
                  <View className="h-7 w-7 items-center justify-center rounded-full bg-violet-200/80 dark:bg-violet-500/25">
                    <Icon as={ArrowUpRight} size={16} className="text-primary" />
                  </View>
                  <Text className={cn("text-[13px] font-semibold", p.overspent > 0 && "text-destructive")}>{p.overspent > 0 ? `${money(p.overspent)} over` : `${pct}% spent`}</Text>
                </View>
                <View className="h-6 w-px bg-foreground/10" />
                <View className="flex-1 flex-row items-center justify-center gap-2">
                  <View className="h-7 w-7 items-center justify-center rounded-full bg-violet-200/80 dark:bg-violet-500/25">
                    <Icon as={ArrowDownLeft} size={16} className="text-primary" />
                  </View>
                  <Text className="text-[13px] font-semibold">{Math.max(0, 100 - pct)}% left</Text>
                </View>
              </View>
            ) : (
              <Text className="mt-2 text-center text-xs text-muted-foreground">Add your salary or any income to see how much is left to spend.</Text>
            )}
          </View>
        </Glass>
      </View>

      {/* The wallet tab, half over the top edge */}
      <View pointerEvents="none" className="absolute left-0 right-0 items-center" style={{ top: -22 }}>
        <View className="h-11 w-11 items-center justify-center rounded-2xl border-4 border-background bg-emerald-200 dark:bg-emerald-800" style={{ shadowColor: "#105e40", shadowOpacity: 0.3, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 4 }}>
          <Icon as={Wallet} size={20} className="text-emerald-800 dark:text-emerald-100" />
        </View>
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={() => openCash()}
        hitSlop={6}
        className="absolute right-3 top-3 h-9 flex-row items-center gap-1.5 rounded-full bg-white px-3.5 active:opacity-80 dark:bg-card"
        style={{ shadowColor: "#5b21b6", shadowOpacity: 0.18, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 2 }}
      >
        <Icon as={Plus} size={16} className="text-primary" />
        <Text className="text-[13px] font-semibold text-primary">Add money</Text>
      </Pressable>
    </View>
  );
}

/** The period the cash counts for: what's in it, dates, days left and a daily budget. */
export function CashPeriodCard({ position, loading, className }: { position: CashPosition; loading?: boolean; className?: string }) {
  const { money, date } = useFormat();
  const p = position.state === "active" ? position : null;
  const upcoming = position.state === "inactive" ? position.upcoming : null;
  const lastEnded = position.state === "inactive" ? position.lastEnded : null;
  const hold = useSavingsHold();
  const perDay = p && p.daysLeft > 0 ? perDayAfterSavings(p.cashInHand, p.daysLeft, hold) : 0;
  return (
    <Card className={cn("p-4", className)}>
      <View className="flex-row items-start justify-between gap-3">
        <View className="min-w-0 flex-1 flex-row items-center gap-2.5">
          <View className="h-9 w-9 items-center justify-center rounded-xl bg-primary/10">
            <Icon as={CalendarClock} size={18} className="text-primary" />
          </View>
          <Text numberOfLines={1} className="flex-1 text-[13px] font-medium text-muted-foreground">
            Period details
          </Text>
        </View>
        {p ? (
          <View className="rounded-full bg-primary/10 px-2.5 py-0.5">
            <Text className="text-xs font-medium text-primary">{p.daysLeft <= 1 ? "Last day" : `${pluralize(p.daysLeft, "day")} left`}</Text>
          </View>
        ) : null}
      </View>
      <View className="pt-4">
        {loading ? (
          <View className="gap-2">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-3 w-56" />
            <Skeleton className="mt-2 h-10 w-full" />
          </View>
        ) : !p ? (
          <Text className="text-sm text-muted-foreground">
            {upcoming
              ? `${upcoming.title} (${money(upcoming.amount)}) starts on ${date(upcoming.startDate)}.`
              : lastEnded
                ? `The last period (${lastEnded.title}) ended on ${date(lastEnded.endDate)}. Add money for the current period.`
                : "No period yet. Add money with the dates it should last, e.g. this month's salary."}
          </Text>
        ) : (
          <>
            <Text numberOfLines={1} className="text-base font-semibold">
              {titleOf(p)}
            </Text>
            <Text className="mt-0.5 text-xs text-muted-foreground">
              {date(p.from)} – {date(p.to)}
            </Text>
            <View className="mt-4 flex-row gap-2 rounded-lg bg-muted/50 px-3 py-1.5">
              {[
                { label: "Added", value: money(p.added) },
                { label: "Spent", value: money(p.spent), tone: p.overspent > 0 ? "text-destructive" : undefined },
                { label: "Per day left", value: money(perDay) },
              ].map((s) => (
                <View key={s.label} className="min-w-0 flex-1 items-center">
                  <Text className="text-[11px] text-muted-foreground">{s.label}</Text>
                  <Text numberOfLines={1} adjustsFontSizeToFit className={cn("text-sm font-semibold", s.tone)}>
                    {s.value}
                  </Text>
                </View>
              ))}
            </View>
            {p.saved > 0 || hold > 0 ? (
              <Text className="mt-2 text-xs text-muted-foreground">
                {p.saved > 0 ? `${money(p.saved)} put into Savings this period. ` : ""}
                {hold > 0 ? `${money(hold)} still to save this month is kept out of the daily amount.` : ""}
              </Text>
            ) : null}
          </>
        )}
      </View>
    </Card>
  );
}

/** Still to put into Savings this month, when that is kept out of daily spending (Budgets › Savings); else 0. */
export function useSavingsHold(): number {
  const { data: savings } = useSavings();
  const { data: cash } = useCash();
  const settings = useSettings();
  return React.useMemo(() => {
    if (!settings.dashboard.holdSavings || !savings?.length) return 0;
    return savingsSummary(savings, cash ?? [], todayKey()).monthLeft;
  }, [savings, cash, settings.dashboard.holdSavings]);
}
