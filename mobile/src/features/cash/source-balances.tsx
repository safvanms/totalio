import * as React from "react";
import { View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Card, Icon, Text } from "~/components/ui";
import { useFormat } from "~/hooks/use-settings";
import { useTheme } from "~/lib/theme";
import { cn } from "~/lib/utils";
import { balancesBySource, type CashPosition } from "@/lib/cash";
import type { ExpensePoint } from "@/lib/types";
import { Meter } from "./kit";
import { useSourceStyle, type SourceStyle } from "./source-style";
import { BankActions } from "./bank-actions";

/**
 * Account page: the current period's balance in each place the money is kept
 * (cash in hand, each bank), one tile each, two per row.
 */
export function SourceBalancesCard({ position, points, className }: { position: CashPosition; points: ExpensePoint[]; className?: string }) {
  const rows = React.useMemo(() => balancesBySource(position, points), [position, points]);
  const styleOf = useSourceStyle();
  if (position.state !== "active" || rows.length === 0) return null;
  return (
    <View accessibilityLabel="Balance by account" className={cn("flex-row flex-wrap gap-3", className)}>
      {rows.map((r, i) => {
        // Odd count: the last tile takes the whole row instead of leaving a gap.
        const full = rows.length === 1 || (rows.length % 2 === 1 && i === rows.length - 1);
        return (
          <View key={r.key} style={{ width: full ? "100%" : "48.4%" }}>
            <AccountTile
              label={r.label}
              tone={styleOf(r)}
              balance={r.balance}
              added={r.added}
              moved={r.transferredIn - r.transferredOut}
              spent={r.spent}
              actions={r.sourceType === "BANK" ? <BankActions bank={r} others={rows} /> : null}
            />
          </View>
        );
      })}
    </View>
  );
}

/**
 * One account's tile: balance, money added and moved, and the spent bar. Also used by Income & Expense › Accounts
 * for a chosen period. `spent` is measured against what it had: added plus or minus what was moved.
 */
export function AccountTile({ label, tone, balance, added, moved, spent, actions }: { label: string; tone: SourceStyle; balance: number; added: number; moved: number; spent: number; actions?: React.ReactNode }) {
  const { money } = useFormat();
  const { colors, dark } = useTheme();
  const negative = balance < 0;
  const had = added + moved;
  const share = had > 0 ? Math.min(1, Math.max(0, spent / had)) : spent > 0 ? 1 : 0;
  const pct = Math.round(share * 100);
  return (
    <Card className={cn("flex-1 overflow-hidden p-3.5", negative && "border-destructive/40")} style={negative ? undefined : { borderColor: `${tone.hex}40` }}>
      <LinearGradient
        pointerEvents="none"
        colors={[`${tone.hex}${dark ? "24" : "14"}`, colors.card, colors.card]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ position: "absolute", inset: 0 }}
      />
      <View pointerEvents="none" className="absolute -right-10 -top-10 h-28 w-28 rounded-full" style={{ backgroundColor: `${tone.hex}1a` }} />
      <View className="min-w-0 flex-row items-center gap-2.5">
        <View className={cn("h-8 w-8 items-center justify-center rounded-lg", tone.chip)}>
          <Icon as={tone.Icon} size={16} className={tone.fg} />
        </View>
        <Text numberOfLines={1} className="flex-1 text-[13px] font-medium">
          {label}
        </Text>
        {actions}
      </View>
      <Text numberOfLines={1} adjustsFontSizeToFit className={cn("mt-3 text-lg font-semibold tracking-tight", negative && "text-destructive")}>
        {money(balance)}
      </Text>
      <Text numberOfLines={1} className="mt-0.5 text-[11px] text-muted-foreground">
        {money(added)} added
        {moved !== 0 ? <Text className={cn("text-[11px]", moved > 0 ? "text-success" : "text-muted-foreground")}>{` · ${moved > 0 ? "+" : "−"}${money(Math.abs(moved))} moved`}</Text> : null}
      </Text>
      <Meter className="mt-3 h-1.5" pct={Math.max(share > 0 ? 3 : 0, pct)} fillClassName={negative ? "bg-destructive" : share >= 0.85 ? "bg-warning" : tone.bar} />
      <View className="mt-2 flex-row items-center justify-between gap-2">
        <Text numberOfLines={1} className="flex-1 text-[11px] text-muted-foreground">
          {negative ? "Overspent" : `${pct}% spent`}
        </Text>
        <Text className="text-[11px] font-medium">{money(spent)}</Text>
      </View>
    </Card>
  );
}
