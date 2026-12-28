import * as React from "react";
import { Pressable, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, PiggyBank, Plus, ReceiptText, type LucideIcon } from "lucide-react-native";
import { Button, Card, Icon, Skeleton, Text } from "~/components/ui";
import { EmptyState, ErrorState } from "~/components/shared/common";
import { Screen } from "~/components/layout/screen";
import { useCategories } from "~/hooks/use-data";
import { useFormat } from "~/hooks/use-settings";
import { cn } from "~/lib/utils";
import { useDialogs } from "~/stores/dialog-store";
import { accountActivity, byDay, type ActivityRow } from "@/lib/account-activity";
import { balancesBySource } from "@/lib/cash";
import { BankActions } from "./bank-actions";
import { BankCard } from "./bank-card";
import { useCashPosition } from "./cash-summary";
import { spentShare } from "./source-balances";

const LOOK: Record<ActivityRow["kind"], { icon: LucideIcon; bg: string; fg: string; label: string }> = {
  added: { icon: ArrowDownLeft, bg: "bg-success/10", fg: "text-success", label: "Money added" },
  "transfer-in": { icon: ArrowLeftRight, bg: "bg-sky-500/10", fg: "text-sky-600 dark:text-sky-400", label: "Transfer in" },
  "transfer-out": { icon: ArrowLeftRight, bg: "bg-muted", fg: "text-muted-foreground", label: "Transfer out" },
  "to-savings": { icon: PiggyBank, bg: "bg-violet-500/10", fg: "text-violet-600 dark:text-violet-400", label: "Into Savings" },
  "from-savings": { icon: PiggyBank, bg: "bg-success/10", fg: "text-success", label: "From Savings" },
  expense: { icon: ArrowUpRight, bg: "bg-rose-500/10", fg: "text-rose-600 dark:text-rose-400", label: "Expense" },
};

/**
 * One account (Account › tap a card), as on the website's /cash/[account]: its
 * card stays fixed at the top while this period's transactions scroll under it.
 */
export function AccountScreen() {
  const { key = "" } = useLocalSearchParams<{ key: string }>();
  const { position, entries, points, loading, error, refetch } = useCashPosition();
  const { data: categories = [] } = useCategories();
  const { money, date } = useFormat();
  const openCash = useDialogs((s) => s.openCash);
  const showExpense = useDialogs((s) => s.showExpense);

  const rows = React.useMemo(() => balancesBySource(position, points), [position, points]);
  const account = rows.find((r) => r.key === key) ?? null;
  const activity = React.useMemo(() => accountActivity(key, position, entries, points), [key, position, entries, points]);
  const days = React.useMemo(() => byDay(activity), [activity]);
  const ledger = React.useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);

  // Renamed, deleted or no longer in this period: back to the list.
  React.useEffect(() => {
    if (!loading && !error && !account && router.canGoBack()) router.back();
  }, [loading, error, account]);

  if (error) {
    return (
      <Screen tabs={false}>
        <ErrorState error={error} onRetry={refetch} />
      </Screen>
    );
  }
  if (loading || !account) {
    return (
      <Screen tabs={false}>
        <Skeleton className="rounded-[20px]" style={{ aspectRatio: 1160 / 730 }} />
        <Skeleton className="mt-4 h-16 rounded-xl" />
        <Skeleton className="mt-3 h-16 rounded-xl" />
      </Screen>
    );
  }

  const moved = account.transferredIn - account.transferredOut;
  const addMoney = () => openCash(null, { sourceType: account.sourceType, bankName: account.bankName });

  return (
    // The first child (the card) sticks to the top while the list scrolls.
    <Screen tabs={false} stickyHeaderIndices={[0]} contentClassName="pt-0">
      <View className="-mx-4 bg-background px-4 pb-3 pt-4">
        <BankCard
          source={account}
          balance={account.balance}
          share={spentShare(account)}
          actions={account.sourceType === "BANK" ? <BankActions bank={account} others={rows} light /> : null}
        />
        <Button icon={Plus} onPress={addMoney} className="mt-3">
          Add money
        </Button>
        <View className="mt-3 flex-row gap-2">
          <Stat label="Added" value={money(account.added)} className="text-success" />
          <Stat label="Moved" value={`${moved > 0 ? "+" : moved < 0 ? "−" : ""}${money(Math.abs(moved))}`} />
          <Stat label="Spent" value={money(account.spent)} className="text-rose-600 dark:text-rose-400" />
        </View>
      </View>

      <View>
        <View className="mb-2 mt-2 flex-row items-baseline justify-between gap-3">
          <Text className="text-lg font-semibold tracking-tight">Transactions</Text>
          {position.state === "active" ? (
            <Text numberOfLines={1} className="text-xs text-muted-foreground">
              {date(position.from)} – {date(position.to)}
            </Text>
          ) : null}
        </View>
        {days.length === 0 ? (
          <Card>
            <EmptyState
              icon={ReceiptText}
              title="No transactions yet"
              description="Money added to this account, transfers and the expenses paid from it this period show here."
              action={
                <Button icon={Plus} onPress={addMoney}>
                  Add money
                </Button>
              }
            />
          </Card>
        ) : (
          <View className="gap-4">
            {days.map((d) => (
              <View key={d.date}>
                <Text className="mb-1.5 px-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">{date(d.date)}</Text>
                <Card className="overflow-hidden">
                  {d.rows.map((r, i) => {
                    const look = LOOK[r.kind];
                    const sub =
                      r.kind === "expense"
                        ? (r.categoryId && ledger.get(r.categoryId)) || look.label
                        : r.kind === "transfer-in"
                          ? `From ${r.other ?? "another account"}`
                          : r.kind === "transfer-out"
                            ? `To ${r.other ?? "another account"}`
                            : look.label;
                    const open = r.kind === "expense" ? () => showExpense(r.id) : r.kind === "added" && r.entry ? () => openCash(r.entry) : undefined;
                    return (
                      <Pressable
                        key={`${r.kind}-${r.id}`}
                        disabled={!open}
                        onPress={open}
                        className={cn("flex-row items-center gap-3 px-4 py-3 active:bg-accent/60", i > 0 && "border-t border-border")}
                      >
                        <View className={cn("h-10 w-10 items-center justify-center rounded-full", look.bg)}>
                          <Icon as={look.icon} size={16} className={look.fg} />
                        </View>
                        <View className="min-w-0 flex-1">
                          <Text numberOfLines={1} className="text-sm font-medium">
                            {r.title}
                          </Text>
                          <Text numberOfLines={1} className="text-xs text-muted-foreground">
                            {sub}
                            {r.note ? ` · ${r.note}` : ""}
                          </Text>
                        </View>
                        <Text className={cn("text-sm font-semibold", r.amount > 0 ? "text-success" : r.kind === "expense" ? "text-rose-600 dark:text-rose-400" : "text-foreground")}>
                          {r.amount > 0 ? "+" : "−"}
                          {money(Math.abs(r.amount))}
                        </Text>
                      </Pressable>
                    );
                  })}
                </Card>
              </View>
            ))}
          </View>
        )}
      </View>
    </Screen>
  );
}

function Stat({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <View className="min-w-0 flex-1 items-center rounded-xl border border-border bg-card px-2 py-2">
      <Text className="text-[11px] text-muted-foreground">{label}</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit className={cn("mt-0.5 text-sm font-semibold", className)}>
        {value}
      </Text>
    </View>
  );
}
