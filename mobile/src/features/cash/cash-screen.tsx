import * as React from "react";
import { Pressable, View, type ScrollView } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Banknote, Crown, Landmark, MoreHorizontal, Pencil, PiggyBank, Plus, Trash2 } from "lucide-react-native";
import { Badge, Button, Card, CardDescription, CardHeader, CardTitle, Icon, Skeleton, Text, confirm, toast } from "~/components/ui";
import { EmptyState, ErrorState, PageHeader } from "~/components/shared/common";
import { Screen } from "~/components/layout/screen";
import { useDeleteCash } from "~/hooks/use-data";
import { useFormat } from "~/hooks/use-settings";
import { usePaidAccess, usePlan } from "~/hooks/use-billing";
import { cn, pluralize } from "~/lib/utils";
import { useDialogs } from "~/stores/dialog-store";
import { useFlows } from "~/stores/flows-store";
import { daysInRange, todayKey } from "@/lib/dates";
import { sourceLabel } from "@/lib/sources";
import type { CashEntry } from "@/lib/types";
import { CashAmountCard, CashPeriodCard, OverspentCard, useCashPosition } from "./cash-summary";
import { ActionSheet } from "./kit";
import { LoansSection } from "./loans";
import { SourceBalancesCard } from "./source-balances";
import { useSourceStyle } from "./source-style";

type Status = "active" | "upcoming" | "ended";

function statusOf(e: CashEntry, today: string, inPool: Set<string>): Status {
  if (e.startDate > today) return "upcoming";
  return inPool.has(e.id) ? "active" : "ended";
}

const GROUPS: { status: Status; title: string; description: string }[] = [
  { status: "active", title: "Current period", description: "Counted in your cash in hand today." },
  { status: "upcoming", title: "Upcoming", description: "Counted from their start date." },
  { status: "ended", title: "Past", description: "Their periods are over; nothing carries over." },
];

/** "Upload statement": bank statement import (paid plans; not in the demo), as on the website's Settings → Data. */
function StatementButton() {
  const access = usePaidAccess();
  const plan = usePlan();
  const openStatement = useFlows((s) => s.openStatement);
  return (
    <Button
      variant="outline"
      size="sm"
      icon={Landmark}
      iconRight={access !== "ok" ? Crown : undefined}
      onPress={() => {
        if (access === "demo") toast.info("Bank statement upload isn't available in the demo. Create your own account to use it.");
        else if (access === "upgrade") router.push(plan?.canPay ? "/plans" : "/settings?s=plan");
        else openStatement();
      }}
    >
      Upload statement
    </Button>
  );
}

/** The Account tab (the website's /cash page): balance, each account, the period, money added and borrowing & lending. */
export function CashScreen() {
  const { position, entries, points, loading, error, refetch } = useCashPosition();
  const styleOf = useSourceStyle();
  const { money, date } = useFormat();
  const openCash = useDialogs((s) => s.openCash);
  const del = useDeleteCash();
  const [menu, setMenu] = React.useState<CashEntry | null>(null);
  const today = todayKey();
  // Dashboard loan cards open this page with ?section=loans (the web uses /cash#loans).
  const { section } = useLocalSearchParams<{ section?: string }>();
  const scrollRef = React.useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [loansY, setLoansY] = React.useState<number | null>(null);
  const scrolledTo = React.useRef<string | undefined>(undefined);
  React.useEffect(() => {
    if (section !== "loans" || loansY == null || loading || scrolledTo.current === section) return;
    scrolledTo.current = section;
    const t = setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, loansY - 12), animated: true }), 250);
    return () => clearTimeout(t);
  }, [section, loansY, loading]);

  const inPool = React.useMemo(() => new Set(position.state === "active" ? position.entries.map((e) => e.id) : []), [position]);
  const grouped = React.useMemo(() => {
    const by: Record<Status, CashEntry[]> = { active: [], upcoming: [], ended: [] };
    for (const e of entries) by[statusOf(e, today, inPool)].push(e);
    by.upcoming.sort((a, b) => (a.startDate < b.startDate ? -1 : 1));
    return by;
  }, [entries, today, inPool]);

  const remove = async (e: CashEntry) => {
    const ok = await confirm({
      title: e.savingId ? "Delete this savings entry?" : `Delete "${e.title}"?`,
      message: e.savingId
        ? e.amount < 0
          ? `${money(-e.amount)} goes back to ${sourceLabel(e)} and out of Savings.`
          : `${money(e.amount)} goes back into Savings and out of ${sourceLabel(e)}.`
        : `${money(e.amount)} will no longer count towards your balance (${sourceLabel(e)}). Your expenses are not affected.`,
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    await del.mutateAsync(e.id);
    toast.success("Deleted");
  };

  return (
    <Screen ref={scrollRef}>
      <PageHeader title="Account" actions={<StatementButton />} />

      {error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : (
        <>
          {/* Combined balance first, then each account, then the period */}
          <CashAmountCard position={position} loading={loading} />
          {!loading && <SourceBalancesCard position={position} points={points} className="mt-3" />}
          <CashPeriodCard position={position} loading={loading} className="mt-3" />
          <OverspentCard position={position} className="mt-3" />

          {loading ? (
            <View className="mt-5 gap-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-16 rounded-xl" />
              ))}
            </View>
          ) : entries.length === 0 ? (
            <Card className="mt-5">
              <EmptyState
                icon={Banknote}
                title="Nothing added yet"
                description="Add your salary, a bonus or any income with the period it should last. Expenses in that period are deducted from it."
                action={
                  <Button icon={Plus} onPress={() => openCash()}>
                    Add money
                  </Button>
                }
              />
            </Card>
          ) : (
            <View className="mt-5 gap-5">
              {GROUPS.filter((g) => grouped[g.status].length).map((g) => (
                <Card key={g.status} className="overflow-hidden">
                  <CardHeader>
                    <CardTitle>{g.title}</CardTitle>
                    <CardDescription>{g.description}</CardDescription>
                  </CardHeader>
                  <View className="border-t border-border">
                    {grouped[g.status].map((e, i) => {
                      if (e.savingId) {
                        const into = e.amount < 0;
                        return (
                          <Pressable
                            key={e.id}
                            onPress={() => setMenu(e)}
                            accessibilityHint="Opens actions"
                            className={cn("flex-row items-center gap-3 px-4 py-3 active:bg-muted/40", i > 0 && "border-t border-border", g.status === "ended" && "opacity-75")}
                          >
                            <View className="h-9 w-9 items-center justify-center rounded-lg bg-success/10">
                              <Icon as={PiggyBank} size={16} className="text-success" />
                            </View>
                            <View className="min-w-0 flex-1">
                              <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
                                <Text numberOfLines={1} className="shrink text-sm font-medium">
                                  {e.title}
                                </Text>
                                <Badge variant="secondary">Savings</Badge>
                              </View>
                              <Text numberOfLines={1} className="text-xs text-muted-foreground">
                                {into ? "From" : "Into"} {sourceLabel(e)} · {date(e.startDate)}
                                {e.note ? ` · ${e.note}` : ""}
                              </Text>
                            </View>
                            <Text className={cn("text-sm font-semibold", !into && "text-success")}>
                              {into ? "−" : "+"}
                              {money(Math.abs(e.amount))}
                            </Text>
                            <Icon as={MoreHorizontal} size={18} className="-mr-1 text-muted-foreground" accessibilityLabel={`Actions for ${e.title}`} />
                          </Pressable>
                        );
                      }
                      const s = styleOf(e);
                      const days = daysInRange(e.startDate, e.endDate);
                      return (
                        <Pressable
                          key={e.id}
                          onPress={() => setMenu(e)}
                          accessibilityHint="Opens actions"
                          className={cn("flex-row items-center gap-3 px-4 py-3 active:bg-muted/40", i > 0 && "border-t border-border", g.status === "ended" && "opacity-75")}
                        >
                          <View className={cn("h-9 w-9 items-center justify-center rounded-lg", s.chip)}>
                            <Icon as={s.Icon} size={16} className={s.fg} />
                          </View>
                          <View className="min-w-0 flex-1">
                            <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
                              <Text numberOfLines={1} className="shrink text-sm font-medium">
                                {e.title}
                              </Text>
                              {g.status === "active" && <Badge variant="success">Active</Badge>}
                              {g.status === "upcoming" && <Badge variant="secondary">Upcoming</Badge>}
                            </View>
                            <Text numberOfLines={1} className="text-xs text-muted-foreground">
                              {sourceLabel(e)} · {e.startDate === e.endDate ? date(e.startDate) : `${date(e.startDate)} – ${date(e.endDate)}`} · {pluralize(days, "day")}
                              {e.note ? ` · ${e.note}` : ""}
                            </Text>
                          </View>
                          <Text className="text-sm font-semibold">{money(e.amount)}</Text>
                          <Icon as={MoreHorizontal} size={18} className="-mr-1 text-muted-foreground" accessibilityLabel={`Actions for ${e.title}`} />
                        </Pressable>
                      );
                    })}
                  </View>
                </Card>
              ))}
            </View>
          )}
        </>
      )}

      <View onLayout={(e) => setLoansY(e.nativeEvent.layout.y)}>
        <BorrowOrBook />
      </View>

      <ActionSheet
        open={!!menu}
        onOpenChange={(o) => !o && setMenu(null)}
        title={menu?.title}
        actions={
          menu
            ? [
                menu.savingId
                  ? { label: "Open Savings", icon: PiggyBank, onPress: () => router.push("/budgets?section=savings") }
                  : { label: "Edit", icon: Pencil, onPress: () => openCash(menu) },
                { label: "Delete", icon: Trash2, destructive: true, onPress: () => remove(menu) },
              ]
            : []
        }
      />
    </Screen>
  );
}

/** Borrowing & lending, for everyone (the Business Credit Book has its own page). */
function BorrowOrBook() {
  return <LoansSection className="mt-5" />;
}
