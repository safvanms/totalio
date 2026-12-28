import * as React from "react";
import { View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Card, Icon, Text } from "~/components/ui";
import { useFormat } from "~/hooks/use-settings";
import { useTheme } from "~/lib/theme";
import { cn } from "~/lib/utils";
import { router } from "expo-router";
import { balancesBySource, type CashPosition, type SourceBalance } from "@/lib/cash";
import { useDialogs } from "~/stores/dialog-store";
import { BankCard } from "./bank-card";
import type { ExpensePoint } from "@/lib/types";
import { Meter } from "./kit";
import type { SourceStyle } from "./source-style";

/** What an account had this period (added plus or minus transfers), and the share of it spent. */
export function spentShare(r: Pick<SourceBalance, "added" | "transferredIn" | "transferredOut" | "spent">) {
  const had = r.added + r.transferredIn - r.transferredOut;
  return had > 0 ? Math.min(1, Math.max(0, r.spent / had)) : r.spent > 0 ? 1 : 0;
}

/**
 * Account tab: each place the money is kept (cash in hand, each bank) as a
 * debit-card style card with this period's balance. Tapping a card opens that
 * account's screen; Add money on a card adds money straight to it.
 */
export function SourceBalancesCard({ position, points, className }: { position: CashPosition; points: ExpensePoint[]; className?: string }) {
  const rows = React.useMemo(() => balancesBySource(position, points), [position, points]);
  const openCash = useDialogs((s) => s.openCash);
  if (position.state !== "active" || rows.length === 0) return null;
  return (
    <View accessibilityLabel="Your accounts" className={cn("gap-3", className)}>
      <Text className="text-lg font-semibold tracking-tight">Your Accounts</Text>
      {rows.map((r) => (
        <BankCard
          key={r.key}
          source={r}
          balance={r.balance}
          share={spentShare(r)}
          onPress={() => router.push({ pathname: "/account/[key]", params: { key: r.key } })}
          onAddMoney={() => openCash(null, { sourceType: r.sourceType, bankName: r.bankName })}
        />
      ))}
    </View>
  );
}

/**
 * One account as a compact 50px row: icon, name with the spent bar, and the balance with what was spent. Used by
 * Income & Expense › Accounts for a chosen period. `spent` is measured against what it had: added plus or minus moved.
 */
export function AccountTile({ label, tone, balance, added, moved, spent, actions }: { label: string; tone: SourceStyle; balance: number; added: number; moved: number; spent: number; actions?: React.ReactNode }) {
  const { money } = useFormat();
  const { colors, dark } = useTheme();
  const negative = balance < 0;
  const had = added + moved;
  const share = had > 0 ? Math.min(1, Math.max(0, spent / had)) : spent > 0 ? 1 : 0;
  const pct = Math.round(share * 100);
  return (
    <Card
      className={cn("h-[50px] flex-row items-center gap-2.5 overflow-hidden rounded-xl px-3", negative && "border-destructive/40")}
      style={negative ? undefined : { borderColor: `${tone.hex}40` }}
    >
      <LinearGradient
        pointerEvents="none"
        colors={[`${tone.hex}${dark ? "24" : "14"}`, colors.card]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={{ position: "absolute", inset: 0 }}
      />
      <View className={cn("h-8 w-8 items-center justify-center rounded-lg", tone.chip)}>
        <Icon as={tone.Icon} size={16} className={tone.fg} />
      </View>
      <View className="min-w-0 flex-1">
        <Text numberOfLines={1} className="text-[13px] font-medium">
          {label}
        </Text>
        <View className="mt-1 flex-row items-center gap-2">
          <Meter className="h-1 flex-1" pct={Math.max(share > 0 ? 3 : 0, pct)} fillClassName={negative ? "bg-destructive" : share >= 0.85 ? "bg-warning" : tone.bar} />
          <Text className="text-[10px] text-muted-foreground">{negative ? "Overspent" : `${pct}% spent`}</Text>
        </View>
      </View>
      <View className="items-end">
        <Text numberOfLines={1} className={cn("text-sm font-semibold tracking-tight", negative && "text-destructive")}>
          {money(balance)}
        </Text>
        <Text className="mt-0.5 text-[10px] text-muted-foreground">{money(spent)} spent</Text>
      </View>
      {actions}
    </Card>
  );
}
