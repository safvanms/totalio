import * as React from "react";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { ArrowDownLeft, ArrowUpRight } from "lucide-react-native";
import { Card, Icon, Text } from "~/components/ui";
import { CountUp } from "~/components/charts";
import { useLoans } from "~/hooks/use-data";
import { useFormat } from "~/hooks/use-settings";
import { cn, pluralize } from "~/lib/utils";
import { sumMoney } from "@/lib/money";
import type { LoanEntry } from "@/lib/types";

/* The website's LoanSummaryCards (src/components/cash/loans.tsx). */

export function loanTotals(loans: LoanEntry[]) {
  const open = loans.filter((l) => !l.settled);
  const borrowed = open.filter((l) => l.type === "BORROWED");
  const lent = open.filter((l) => l.type === "LENT");
  return {
    owe: sumMoney(borrowed.map((l) => l.outstanding)),
    owed: sumMoney(lent.map((l) => l.outstanding)),
    oweCount: borrowed.length,
    owedCount: lent.length,
    any: loans.length > 0,
  };
}

const TONE = {
  BORROWED: { bg: "bg-rose-500/10", fg: "text-rose-600 dark:text-rose-400", icon: ArrowDownLeft },
  LENT: { bg: "bg-sky-500/10", fg: "text-sky-600 dark:text-sky-400", icon: ArrowUpRight },
} as const;

/** Two cards with the combined amounts still open (shown once anything was added). */
export function LoanSummaryCards({ className }: { className?: string }) {
  const { data, isLoading } = useLoans();
  const { money } = useFormat();
  const t = React.useMemo(() => loanTotals(data ?? []), [data]);
  if (isLoading || !t.any) return null;
  const cards = [
    { type: "BORROWED" as const, label: "You owe (borrowed)", amount: t.owe, count: t.oweCount },
    { type: "LENT" as const, label: "Owed to you (lent)", amount: t.owed, count: t.owedCount },
  ];
  return (
    <View className={cn("flex-row gap-3", className)} accessibilityLabel="Borrowing and lending">
      {cards.map((c) => (
        <Pressable key={c.type} className="flex-1" onPress={() => router.push({ pathname: "/cash", params: { section: "loans" } })} accessibilityRole="button">
          <Card className="flex-1 min-w-0 p-3.5">
            <View className="flex-row items-start justify-between gap-2">
              <Text className="min-w-0 flex-1 text-xs font-medium leading-snug text-muted-foreground">{c.label}</Text>
              <View className={cn("h-8 w-8 items-center justify-center rounded-lg", TONE[c.type].bg)}>
                <Icon as={TONE[c.type].icon} size={16} className={TONE[c.type].fg} />
              </View>
            </View>
            <View className="mt-auto min-w-0 pt-1">
              <CountUp value={c.amount} format={(n) => money(n)} className="text-xl font-semibold tracking-tight" />
              <Text numberOfLines={1} className="mt-0.5 text-[11px] text-muted-foreground">
                {c.count ? pluralize(c.count, "open entry", "open entries") : "All settled"}
              </Text>
            </View>
          </Card>
        </Pressable>
      ))}
    </View>
  );
}
