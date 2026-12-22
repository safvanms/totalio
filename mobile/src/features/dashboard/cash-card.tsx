import * as React from "react";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { AlertTriangle, ArrowDown, ArrowUp, Plus, Wallet } from "lucide-react-native";
import { Card, Icon, Skeleton, Text } from "~/components/ui";
import { CountUp, Sparkline } from "~/components/charts";
import { useCash, useExpensePoints } from "~/hooks/use-data";
import { useFormat } from "~/hooks/use-settings";
import { cn } from "~/lib/utils";
import { useDialogs } from "~/stores/dialog-store";
import { activeCashWindow, cashBalanceSeries, cashPosition, type CashPosition, type CashSeriesPoint } from "@/lib/cash";
import { todayKey } from "@/lib/dates";

/* The dashboard's part of the website's src/components/cash/cash-summary.tsx. */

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
    points,
    loading: cash.isLoading || (!!cashWindow && pts.isLoading),
    error: cash.error ?? pts.error,
  };
}

/** "Total Balance": the compact gradient card from the website's dashboard. */
export function CashInHandCard({ position, loading, asOf, series, className }: { position: CashPosition; loading?: boolean; asOf?: string; series?: CashSeriesPoint[]; className?: string }) {
  const { money, date } = useFormat();
  const past = !!asOf && asOf < todayKey();
  const amount = position.state === "active" ? position.cashInHand : null;
  const leftShare = position.state === "active" ? Math.round((1 - position.spentShare) * 100) : null;
  // Half or more left: light green; less (or overspent): light red.
  const healthy = position.state !== "active" || (position.overspent === 0 && (leftShare ?? 0) >= 50);
  const toneColor = healthy ? "#86efac" : "#fca5a5";
  const real = !!series && series.length > 1;

  if (!loading && amount === null) {
    return <EmptyBalanceCard ended={position.state === "inactive"} past={past ? date(asOf!) : null} className={className} />;
  }

  return (
    <Pressable onPress={() => router.push("/cash")} accessibilityRole="button" accessibilityHint="Opens your account details" className={className}>
      <LinearGradient
        colors={["#4338ca", "#7c3aed", "#8b5cf6"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ borderRadius: 16, overflow: "hidden", paddingHorizontal: 18, paddingVertical: 15, shadowColor: "#7c3aed", shadowOpacity: 0.25, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 6 }}
      >
        {/* Soft highlight in the top-right corner */}
        <View pointerEvents="none" className="absolute -right-16 -top-20 h-56 w-56 rounded-full bg-white/10" />
        <View className="flex-row items-center justify-between gap-3">
          <View className="min-w-0 flex-1">
            <Text numberOfLines={1} className="text-[13px] font-medium text-white/85">
              Total Balance
              {past ? <Text className="text-[13px] font-normal text-white/70"> · as of {date(asOf!)}</Text> : null}
            </Text>
            <View className="mt-2">
              {loading ? (
                <Skeleton className="h-8 w-36 bg-white/20" />
              ) : amount === null ? (
                <Text className="text-2xl font-semibold tracking-tight text-white/80">Nothing added</Text>
              ) : (
                <CountUp value={amount} format={(n) => money(n)} className="text-[30px] font-bold leading-[34px] tracking-tight text-white" />
              )}
            </View>
          </View>
          <Sparkline values={real ? series!.map((s) => s.total) : [3, 5, 4, 7, 6, 9, 7, 11, 10, 13]} muted={!real} color={toneColor} width={112} height={48} />
        </View>
        {/* Where the period's money went: a thin bar and the three amounts */}
        {position.state === "active" && !loading ? (
          <View className="mt-3">
            <View className="h-1.5 overflow-hidden rounded-full bg-white/20">
              <View className="h-full rounded-full" style={{ width: `${Math.min(100, Math.round(position.spentShare * 100))}%`, backgroundColor: toneColor }} />
            </View>
            <View className="mt-2.5 flex-row gap-2">
              {[
                { label: "ADDED", value: position.added },
                { label: "SPENT", value: position.spent },
                { label: "SAVED", value: position.saved },
              ].map((r) => (
                <View
                  key={r.label}
                  className="min-w-0 flex-1 rounded-2xl border border-white/15 bg-white/15 px-3 py-2"
                  style={{
                    shadowColor: "#1e0a50",
                    shadowOpacity: 0.3,
                    shadowRadius: 6,
                    shadowOffset: { width: 0, height: 3 },
                    elevation: 2,
                  }}
                >
                  <Text className="text-[10px] font-medium tracking-wide text-white/65">{r.label}</Text>
                  <Text numberOfLines={1} adjustsFontSizeToFit className="text-[13px] font-semibold text-white">
                    {money(r.value || 0)}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}
        {/* "% left" on the left, Details at the end of the same line */}
        <View className="mt-2.5 flex-row items-center justify-between gap-3 pt-1">
          {leftShare !== null && !loading ? (
            <View className="min-w-0 flex-1 flex-row items-center gap-1">
              <Icon as={position.state === "active" && position.overspent > 0 ? ArrowDown : ArrowUp} size={14} color={toneColor} />
              <Text numberOfLines={1} className="text-[13px] font-medium" style={{ color: toneColor }}>
                {position.state === "active" && position.overspent > 0 ? `${money(position.overspent)} overspent` : `${leftShare}% left`}
              </Text>
            </View>
          ) : (
            <View />
          )}
          <Text className="text-xs font-semibold text-white">Details</Text>
        </View>
      </LinearGradient>
    </Pressable>
  );
}

/** The balance card before any money is added: a ₹0, one line of help and an Add money button. */
function EmptyBalanceCard({ ended, past, className }: { ended: boolean; past: string | null; className?: string }) {
  const { money } = useFormat();
  const { openCash } = useDialogs();
  return (
    <Pressable onPress={() => router.push("/cash")} accessibilityRole="button" accessibilityHint="Opens your account details" className={className}>
      <LinearGradient
        colors={["#4338ca", "#7c3aed", "#8b5cf6"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ borderRadius: 16, overflow: "hidden", paddingHorizontal: 18, paddingVertical: 15, shadowColor: "#7c3aed", shadowOpacity: 0.25, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 6 }}
      >
        <View pointerEvents="none" className="absolute -right-16 -top-20 h-56 w-56 rounded-full bg-white/10" />
        <View className="flex-row items-start justify-between gap-3">
          <View className="min-w-0 flex-1">
            <Text numberOfLines={1} className="text-[13px] font-medium text-white/85">
              Total Balance
              {past ? <Text className="text-[13px] font-normal text-white/70"> · as of {past}</Text> : null}
            </Text>
            <Text className="mt-2 text-[30px] font-bold leading-[34px] tracking-tight text-white/90">{money(0)}</Text>
          </View>
          <View className="h-11 w-11 items-center justify-center rounded-2xl border border-white/20 bg-white/15">
            <Icon as={Wallet} size={20} className="text-white" />
          </View>
        </View>
        <Text className="mt-2 text-[13px] leading-[18px] text-white/75">
          {ended ? "Your last period has ended. Add money for this one to see what's left." : "Add your salary, cash or bank balance to see what's left to spend."}
        </Text>
        <View className="mt-3.5 flex-row items-center justify-between gap-3">
          <Pressable
            onPress={() => openCash()}
            accessibilityRole="button"
            className="h-9 flex-row items-center gap-1.5 rounded-full bg-white px-4 active:opacity-80"
            style={{ shadowColor: "#1e0a50", shadowOpacity: 0.3, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 3 }}
          >
            <Icon as={Plus} size={16} color="#6d28d9" />
            <Text className="text-[13px] font-semibold" style={{ color: "#6d28d9" }}>
              Add money
            </Text>
          </Pressable>
          <Text className="text-xs font-semibold text-white/85">Details</Text>
        </View>
      </LinearGradient>
    </Pressable>
  );
}

/** Shown only when spending exceeds the cash added for the period. */
export function OverspentCard({ position, className }: { position: CashPosition; className?: string }) {
  const { money } = useFormat();
  if (position.state !== "active" || position.overspent <= 0) return null;
  return (
    <Card className={cn("border-destructive/30 bg-destructive/5 p-3.5", className)} accessibilityRole="alert">
      <View className="flex-row items-start justify-between gap-2">
        <Text className="text-xs font-medium leading-snug text-destructive">Overspent</Text>
        <View className="h-8 w-8 items-center justify-center rounded-lg bg-destructive/10">
          <Icon as={AlertTriangle} size={16} className="text-destructive" />
        </View>
      </View>
      <CountUp value={position.overspent} format={(n) => money(n)} className="mt-1 text-xl font-semibold tracking-tight text-destructive" />
      <Text className="mt-0.5 text-[11px] text-muted-foreground">spent beyond the {money(position.added)} added for this period</Text>
    </Card>
  );
}
