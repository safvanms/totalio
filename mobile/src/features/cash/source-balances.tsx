import * as React from "react";
import { View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Card, Icon, Text } from "~/components/ui";
import { useFormat } from "~/hooks/use-settings";
import { useTheme } from "~/lib/theme";
import { cn } from "~/lib/utils";
import { balancesBySource, type CashPosition, type SourceBalance } from "@/lib/cash";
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
            <AccountTile row={r} tone={styleOf(r)} others={rows} />
          </View>
        );
      })}
    </View>
  );
}

function AccountTile({ row: r, tone, others }: { row: SourceBalance; tone: SourceStyle; others: SourceBalance[] }) {
  const { money } = useFormat();
  const { colors, dark } = useTheme();
  const negative = r.balance < 0;
  const share = r.added > 0 ? Math.min(1, Math.max(0, r.spent / r.added)) : r.spent > 0 ? 1 : 0;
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
          {r.label}
        </Text>
        {r.sourceType === "BANK" ? <BankActions bank={r} others={others} /> : null}
      </View>
      <Text numberOfLines={1} adjustsFontSizeToFit className={cn("mt-3 text-lg font-semibold tracking-tight", negative && "text-destructive")}>
        {money(r.balance)}
      </Text>
      <Text numberOfLines={1} className="mt-0.5 text-[11px] text-muted-foreground">
        {money(r.added)} added
      </Text>
      <Meter className="mt-3 h-1.5" pct={Math.max(share > 0 ? 3 : 0, pct)} fillClassName={negative ? "bg-destructive" : share >= 0.85 ? "bg-warning" : tone.bar} />
      <View className="mt-2 flex-row items-center justify-between gap-2">
        <Text numberOfLines={1} className="flex-1 text-[11px] text-muted-foreground">
          {negative ? "Overspent" : `${pct}% spent`}
        </Text>
        <Text className="text-[11px] font-medium">{money(r.spent)}</Text>
      </View>
    </Card>
  );
}
