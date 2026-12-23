import * as React from "react";
import { View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { ArrowDownLeft, ArrowUpRight, Calculator, ChevronLeft, ChevronRight, Crown, Landmark, ListOrdered, Lock, PiggyBank, Scale, Tags, Wallet, type LucideIcon } from "lucide-react-native";
import { Button, Card, CardDescription, CardTitle, Icon, Skeleton, Text } from "~/components/ui";
import { CategoryIcon, EmptyState, ErrorState, PageHeader } from "~/components/shared/common";
import { DateRangeFilter } from "~/components/shared/date-range-filter";
import { Screen } from "~/components/layout/screen";
import { ExportMenu } from "~/features/reports/export-menu";
import { Meter } from "~/features/cash/kit";
import { useCash, useCategories, useExpensePoints } from "~/hooks/use-data";
import { useDateRange } from "~/hooks/use-date-range";
import { useFormat } from "~/hooks/use-settings";
import { useIsBusiness } from "~/hooks/use-terms";
import { PAYMENTS } from "~/lib/config";
import { cn } from "~/lib/utils";
import { useUser } from "~/stores/auth-store";
import { describeRange } from "@/lib/dates";
import { accountUsage, incomeExpense, incomeExpenseTables, totalUsage, type IncomeExpense, type StatementLine, type Usage } from "@/lib/income-expense";

/* Income & Expense (Totalio Business), the app's side of src/components/business/income-expense-view.tsx. */

const TITLE = "Income & Expense";
const DESCRIPTION = "Money in, money out, cash in hand and every bank, for any period";

export function IncomeExpenseScreen() {
  const business = useIsBusiness();
  return <Screen tabs={false}>{business ? <IncomeExpenseSection /> : <IncomeExpenseLocked />}</Screen>;
}

function IncomeExpenseLocked() {
  const user = useUser();
  return (
    <>
      <PageHeader title={TITLE} description={DESCRIPTION} />
      <Card className="items-center gap-2 px-6 py-10">
        <View className="h-12 w-12 items-center justify-center rounded-full bg-primary">
          <Icon as={Scale} size={24} className="text-primary-foreground" />
          <View className="absolute -bottom-0.5 -right-0.5 h-5 w-5 items-center justify-center rounded-full border-2 border-card bg-muted">
            <Icon as={Lock} size={10} className="text-muted-foreground" />
          </View>
        </View>
        <CardTitle className="text-base">{TITLE}</CardTitle>
        <CardDescription className="text-center">
          One statement for today, this week, this month or any dates: income, expenses, cash in hand and each bank, ledger-wise totals with your grouped ledgers, and every entry. Save it as PDF, Excel or CSV.
        </CardDescription>
        {user?.isDemo || !PAYMENTS ? (
          <Text className="text-xs font-medium text-muted-foreground">Available on Totalio Business.</Text>
        ) : (
          <Button variant="outline" icon={Crown} className="mt-1 border-violet-300 dark:border-violet-400/40" textClassName="text-violet-700 dark:text-violet-300" onPress={() => router.push("/plans")}>
            Upgrade to Business
          </Button>
        )}
      </Card>
    </>
  );
}

/** Entries per page in the list */
const PAGE_SIZE = 20;

function IncomeExpenseSection() {
  const { money, date, dateFormat } = useFormat();
  const { state, range, setState } = useDateRange("income-expense");
  const cats = useCategories();
  const pts = useExpensePoints(range);
  const cash = useCash();
  const [page, setPage] = React.useState(0);
  const [rangeKey, setRangeKey] = React.useState(`${range.from}|${range.to}`);
  // Back to the first page when the period changes (set during render, not in an effect).
  if (rangeKey !== `${range.from}|${range.to}`) {
    setRangeKey(`${range.from}|${range.to}`);
    setPage(0);
  }

  const loading = cats.isLoading || pts.isLoading || cash.isLoading;
  const error = cats.error ?? pts.error ?? cash.error;
  const s = React.useMemo(() => incomeExpense(cash.data ?? [], pts.data ?? [], cats.data ?? [], range), [cash.data, pts.data, cats.data, range]);
  const ledgerById = React.useMemo(() => new Map((cats.data ?? []).map((c) => [c.id, c])), [cats.data]);
  const period = describeRange(range, dateFormat);
  const empty = !loading && !s.lines.length && s.accounts.every((a) => !a.transferIn && !a.transferOut);

  const header = (
    <PageHeader title={TITLE} description={DESCRIPTION}>
      <DateRangeFilter state={state} range={range} onChange={setState} />
      <ExportMenu getTables={() => incomeExpenseTables(s, period, date)} filename="totalio-income-expense" heading={`${TITLE} – ${period}`} label="Download" variant="default" disabled={loading || empty} />
    </PageHeader>
  );

  if (error) {
    return (
      <>
        {header}
        <ErrorState
          error={error}
          onRetry={() => {
            void cats.refetch();
            void pts.refetch();
            void cash.refetch();
          }}
        />
      </>
    );
  }

  const pages = Math.max(1, Math.ceil(s.lines.length / PAGE_SIZE));
  const shown = s.lines.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  return (
    <>
      {header}
      <SummaryCard s={s} loading={loading} money={money} period={period} />

      {empty ? (
        <EmptyState className="mt-4" icon={Scale} title="Nothing in this period" description={`No money added and no expenses in ${period}. Pick another period above.`} />
      ) : (
        <View className="mt-4 gap-4">
          <Card className="overflow-hidden">
            <SectionTitle icon={Landmark} title="Accounts" description="Cash in hand and each bank in this period" />
            {loading ? <ListSkeleton /> : <Accounts s={s} money={money} />}
          </Card>

          <Card className="overflow-hidden">
            <SectionTitle icon={Tags} title="Ledger-wise expenses" description="Grouped ledgers are worked out from their formulas" />
            {loading ? (
              <ListSkeleton />
            ) : (
              <View>
                {s.ledgers.map((l) => (
                  <View key={l.id} className="flex-row items-center gap-3 border-t border-border px-4 py-3">
                    <CategoryIcon icon={l.icon} color={l.color} size="sm" />
                    <View className="min-w-0 flex-1">
                      <View className="flex-row items-baseline gap-1.5">
                        <Text numberOfLines={1} className="shrink text-sm font-medium">
                          {l.name}
                        </Text>
                        <Text className="font-mono text-[11px] text-muted-foreground">{l.code}</Text>
                      </View>
                      <View className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                        <View className="h-full rounded-full" style={{ width: `${Math.max(2, l.share)}%`, backgroundColor: l.color }} />
                      </View>
                    </View>
                    <View className="items-end">
                      <Text className="text-sm font-semibold">{money(l.total)}</Text>
                      <Text className="text-[11px] text-muted-foreground">
                        {l.share}% · {l.entries} {l.entries === 1 ? "entry" : "entries"}
                      </Text>
                    </View>
                  </View>
                ))}
                {!s.ledgers.length && <Text className="border-t border-border px-4 py-8 text-center text-sm text-muted-foreground">No expenses in this period.</Text>}
                {s.groups.map((g) => (
                  <View key={g.id} className="flex-row items-center gap-3 border-t border-border bg-primary/5 px-4 py-3">
                    <CategoryIcon icon={g.icon} color={g.color} size="sm" />
                    <View className="min-w-0 flex-1">
                      <View className="flex-row items-center gap-1.5">
                        <Text numberOfLines={1} className="shrink text-sm font-medium">
                          {g.name}
                        </Text>
                        <Icon as={Calculator} size={14} className="text-primary" />
                        <Text className="font-mono text-[11px] text-muted-foreground">{g.code}</Text>
                      </View>
                      <Text numberOfLines={1} className="font-mono text-[11px] text-muted-foreground">
                        {g.formula}
                      </Text>
                    </View>
                    <View className="items-end">
                      <Text className="text-sm font-semibold">{g.value === null ? "—" : money(g.value)}</Text>
                      <Text className="text-[11px] text-muted-foreground">
                        {g.entries} {g.entries === 1 ? "entry" : "entries"}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
            )}
          </Card>

          <Card className="overflow-hidden">
            <SectionTitle icon={ListOrdered} title="All entries" description={`Money added and spent, newest first · ${period}`} />
            {loading ? (
              <ListSkeleton rows={6} />
            ) : (
              <View>
                {shown.map((l) => (
                  <EntryRow key={`${l.kind}-${l.id}`} line={l} money={money} date={date} ledger={ledgerById.get(l.ledgerId)} />
                ))}
                {pages > 1 && (
                  <View className="flex-row items-center justify-between border-t border-border px-3 py-2.5">
                    <Button variant="ghost" size="sm" icon={ChevronLeft} disabled={page === 0} onPress={() => setPage((p) => p - 1)}>
                      Newer
                    </Button>
                    <Text className="text-xs text-muted-foreground">
                      {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, s.lines.length)} of {s.lines.length}
                    </Text>
                    <Button variant="ghost" size="sm" iconRight={ChevronRight} disabled={page >= pages - 1} onPress={() => setPage((p) => p + 1)}>
                      Older
                    </Button>
                  </View>
                )}
              </View>
            )}
          </Card>
        </View>
      )}
    </>
  );
}

function SectionTitle({ icon, title, description }: { icon: LucideIcon; title: string; description: string }) {
  return (
    <View className="flex-row items-center gap-3 p-4">
      <View className="h-10 w-10 items-center justify-center rounded-xl bg-primary/10">
        <Icon as={icon} size={20} className="text-primary" />
      </View>
      <View className="min-w-0 flex-1">
        <Text className="text-base font-semibold">{title}</Text>
        <Text className="text-xs text-muted-foreground">{description}</Text>
      </View>
    </View>
  );
}

function ListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <View className="gap-3 border-t border-border p-4">
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} className="flex-row items-center gap-3">
          <Skeleton className="h-8 w-8 rounded-lg" />
          <View className="flex-1 gap-1.5">
            <Skeleton className="h-3.5 w-1/2" />
            <Skeleton className="h-3 w-1/3" />
          </View>
          <Skeleton className="h-4 w-16" />
        </View>
      ))}
    </View>
  );
}

/** Income, expenses and the net for the period on one gradient card, like the dashboard's balance card. */
function SummaryCard({ s, loading, money, period }: { s: IncomeExpense; loading: boolean; money: (n: number) => string; period: string }) {
  const entries = s.ledgers.reduce((t, l) => t + l.entries, 0);
  const spent = s.income > 0 ? Math.round((s.expenses / s.income) * 100) : s.expenses > 0 ? 100 : 0;
  const healthy = s.net >= 0 && spent < 85;
  return (
    <LinearGradient
      colors={["#4338ca", "#7c3aed", "#8b5cf6"]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={{ borderRadius: 20, overflow: "hidden", padding: 16, shadowColor: "#7c3aed", shadowOpacity: 0.25, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 6 }}
    >
      <View pointerEvents="none" className="absolute -right-16 -top-24 h-64 w-64 rounded-full bg-white/10" />
      <View pointerEvents="none" className="absolute -bottom-28 -left-12 h-56 w-56 rounded-full bg-indigo-400/20" />
      <View className="flex-row items-start justify-between gap-3">
        <View className="min-w-0 flex-1">
          <Text numberOfLines={1} className="text-[13px] font-medium text-white/85">
            {s.net >= 0 ? "Net income" : "Net loss"}
            <Text className="text-[13px] font-normal text-white/65"> · {period}</Text>
          </Text>
          {loading ? (
            <Skeleton className="mt-2.5 h-9 w-44 bg-white/20" />
          ) : (
            <Text numberOfLines={1} adjustsFontSizeToFit className={cn("mt-2 text-[32px] font-bold leading-none tracking-tight text-white", s.net < 0 && "text-rose-100")}>
              {money(s.net)}
            </Text>
          )}
        </View>
        <View className="h-10 w-10 items-center justify-center rounded-2xl border border-white/25 bg-white/15">
          <Icon as={Scale} size={20} className="text-white" />
        </View>
      </View>
      <View className="mt-4">
        <View className="h-1.5 overflow-hidden rounded-full bg-white/20" accessibilityRole="progressbar" accessibilityLabel="Share of income spent" accessibilityValue={{ min: 0, max: 100, now: Math.min(100, spent) }}>
          {!loading && spent > 0 ? <View className="h-full rounded-full" style={{ width: `${Math.max(2, Math.min(100, spent))}%`, backgroundColor: healthy ? "#86efac" : "#fca5a5" }} /> : null}
        </View>
        {!loading ? (
          <View className="mt-2 flex-row justify-between gap-3">
            <Text className="text-xs text-white/80">{spent}% of income spent</Text>
            <Text numberOfLines={1} className="shrink text-xs text-white/80">
              <Text className="text-xs font-semibold text-white">{money(s.left)}</Text> left
            </Text>
          </View>
        ) : null}
      </View>
      <View className="mt-4 flex-row gap-2.5">
        <Flow icon={ArrowDownLeft} label="Income" value={money(s.income)} sub="Money added" loading={loading} tint="bg-emerald-400/30" />
        <Flow icon={ArrowUpRight} label="Expenses" value={money(s.expenses)} sub={`${entries} ${entries === 1 ? "entry" : "entries"}`} loading={loading} tint="bg-rose-400/30" />
      </View>
    </LinearGradient>
  );
}

function Flow({ icon, label, value, sub, loading, tint }: { icon: LucideIcon; label: string; value: string; sub: string; loading: boolean; tint: string }) {
  return (
    <View className="min-w-0 flex-1 rounded-2xl border border-white/20 bg-white/10 p-3">
      <View className="flex-row items-center gap-2">
        <View className={cn("h-7 w-7 items-center justify-center rounded-full", tint)}>
          <Icon as={icon} size={14} className="text-white" />
        </View>
        <Text numberOfLines={1} className="flex-1 text-xs font-medium text-white/85">
          {label}
        </Text>
      </View>
      {loading ? (
        <Skeleton className="mt-2.5 h-6 w-3/4 bg-white/20" />
      ) : (
        <>
          <Text numberOfLines={1} adjustsFontSizeToFit className="mt-2 text-lg font-semibold tracking-tight text-white">
            {value}
          </Text>
          <Text numberOfLines={1} className="text-[11px] text-white/70">
            {sub}
          </Text>
        </>
      )}
    </View>
  );
}

const TONE: Record<Usage["tone"], string> = { ok: "bg-primary", warn: "bg-warning", over: "bg-destructive" };

/** A spent-share bar with "₹x spent" and "y% of ₹z" under it, as on the Account page. */
function UsageBar({ u, money, thin, what = "spent" }: { u: Usage; money: (n: number) => string; thin?: boolean; what?: string }) {
  return (
    <View>
      <Meter label="Share spent" pct={u.used > 0 ? Math.max(2, u.pct) : 0} fillClassName={TONE[u.tone]} className={thin ? "h-1.5" : undefined} />
      <View className="mt-2 flex-row justify-between gap-3">
        <Text numberOfLines={1} className="shrink text-xs text-muted-foreground">
          <Text className="text-xs font-medium text-foreground">{money(u.used)}</Text> {what}
        </Text>
        <Text className={cn("text-xs text-muted-foreground", u.tone === "over" && "font-medium text-destructive")}>{u.available > 0 ? `${u.pct}% of ${money(u.available)}` : "Nothing came in"}</Text>
      </View>
    </View>
  );
}

/** "Left in accounts" in the Account page's Total Balance style, then cash in hand and each bank with its own bar. */
function Accounts({ s, money }: { s: IncomeExpense; money: (n: number) => string }) {
  if (!s.accounts.length) return <Text className="border-t border-border px-4 py-8 text-center text-sm text-muted-foreground">No account had money in this period.</Text>;
  return (
    <View>
      <View className="mx-4 mb-4 gap-4 rounded-2xl border border-border bg-primary/5 p-4">
        <View className="flex-row items-center gap-2.5">
          <View className="h-9 w-9 items-center justify-center rounded-xl bg-primary/10">
            <Icon as={Wallet} size={18} className="text-primary" />
          </View>
          <Text numberOfLines={1} className="flex-1 text-[13px] font-medium text-muted-foreground">
            Left in accounts
          </Text>
        </View>
        <Text numberOfLines={1} adjustsFontSizeToFit className={cn("text-3xl font-semibold leading-none tracking-tight", s.left < 0 && "text-destructive", s.left === 0 && "text-muted-foreground")}>
          {money(s.left)}
        </Text>
        <UsageBar u={totalUsage(s)} money={money} what={s.saved ? "spent + saved" : "spent"} />
      </View>
      {s.accounts.map((a) => {
        const moved = a.transferIn - a.transferOut;
        const cashRow = a.sourceType === "CASH";
        return (
          <View key={a.key} className="border-t border-border px-4 py-4">
            <View className="flex-row items-center gap-3">
              <View className={cn("h-9 w-9 items-center justify-center rounded-xl", cashRow ? "bg-emerald-500/10" : "bg-sky-500/10")}>
                <Icon as={cashRow ? Wallet : Landmark} size={18} className={cashRow ? "text-emerald-600 dark:text-emerald-400" : "text-sky-600 dark:text-sky-400"} />
              </View>
              <View className="min-w-0 flex-1">
                <Text numberOfLines={1} className="text-sm font-medium">
                  {a.label}
                </Text>
                <Text numberOfLines={1} className="text-[11px] text-muted-foreground">
                  In {money(a.moneyIn)}
                  {moved !== 0 ? ` · Transfers ${moved > 0 ? "+" : ""}${money(moved)}` : ""}
                </Text>
              </View>
              <View className="items-end">
                <Text className={cn("text-base font-semibold tracking-tight", a.net < 0 && "text-destructive")}>{money(a.net)}</Text>
                <Text className="text-[11px] text-muted-foreground">left</Text>
              </View>
            </View>
            <View className="mt-3 pl-12">
              <UsageBar u={accountUsage(a)} money={money} thin what={a.saved ? "spent + saved" : "spent"} />
            </View>
          </View>
        );
      })}
    </View>
  );
}

function EntryRow({ line: l, money, date, ledger }: { line: StatementLine; money: (n: number) => string; date: (k: string) => string; ledger?: { icon: string; color: string } }) {
  const inflow = l.moneyIn > 0;
  return (
    <View className="flex-row items-center gap-3 border-t border-border px-4 py-3">
      {l.kind === "expense" && ledger ? (
        <CategoryIcon icon={ledger.icon} color={ledger.color} size="sm" />
      ) : (
        <View className={cn("h-8 w-8 items-center justify-center rounded-lg", l.kind === "income" ? "bg-emerald-500/10" : "bg-violet-500/10")}>
          <Icon as={l.kind === "income" ? ArrowDownLeft : PiggyBank} size={16} className={l.kind === "income" ? "text-emerald-600 dark:text-emerald-400" : "text-violet-600 dark:text-violet-400"} />
        </View>
      )}
      <View className="min-w-0 flex-1">
        <Text numberOfLines={1} className="text-sm font-medium">
          {l.particular}
        </Text>
        <Text numberOfLines={1} className="text-[11px] text-muted-foreground">
          {[l.ledger, l.account, date(l.date)].filter(Boolean).join(" · ")}
        </Text>
      </View>
      <Text className={cn("text-sm font-semibold", inflow ? "text-success" : "text-destructive")}>
        {inflow ? "+" : "−"}
        {money(inflow ? l.moneyIn : l.moneyOut)}
      </Text>
    </View>
  );
}
