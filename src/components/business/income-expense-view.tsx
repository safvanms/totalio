"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, Calculator, Crown, Landmark, ListOrdered, Lock, PiggyBank, Scale, Tags, Wallet } from "lucide-react";
import { CategoryIcon, EmptyState, ErrorState, PageHeader, SectionHeader } from "@/components/shared/common";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { ExportMenu } from "@/components/shared/export-menu";
import { Pagination } from "@/components/shared/pagination";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardTitle, Skeleton } from "@/components/ui/primitives";
import { useUser } from "@/components/auth/user-context";
import { useCash, useCategories, useExpensePoints } from "@/hooks/use-data";
import { useDateRange } from "@/hooks/use-date-range";
import { useFormat } from "@/hooks/use-settings";
import { useIsBusiness } from "@/hooks/use-terms";
import { describeRange } from "@/lib/dates";
import { accountUsage, incomeExpense, incomeExpenseTables, totalUsage, type IncomeExpense, type StatementLine, type Usage } from "@/lib/income-expense";
import { cn } from "@/lib/utils";

/* Income & Expense (Totalio Business): money in, money out, every account and ledger for one period, and the download. */

export function IncomeExpenseView() {
  const business = useIsBusiness();
  return business ? <IncomeExpenseSection /> : <IncomeExpenseLocked />;
}

const TITLE = "Income & Expense";
const DESCRIPTION = "Money in, money out, cash in hand and every bank, for any period";

function IncomeExpenseLocked() {
  const user = useUser();
  return (
    <>
      <PageHeader title={TITLE} description={DESCRIPTION} />
      <Card className="flex min-h-[18rem] flex-col items-center justify-center gap-2 px-6 text-center">
        <span className="relative flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm">
          <Scale className="h-6 w-6" aria-hidden />
          <span className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-card bg-muted text-muted-foreground">
            <Lock className="h-2.5 w-2.5" aria-hidden />
          </span>
        </span>
        <CardTitle className="text-base">{TITLE}</CardTitle>
        <CardDescription className="max-w-md">
          One statement for today, this week, this month or any dates: income, expenses, cash in hand and each bank, ledger-wise totals with your grouped ledgers, and every entry. Download it as PDF, Excel or CSV.
        </CardDescription>
        {user.isDemo ? (
          <p className="text-xs font-medium text-muted-foreground">Available on Totalio Business.</p>
        ) : (
          <Button asChild variant="outline" className="mt-1 border-violet-300 text-violet-700 hover:bg-violet-50 dark:border-violet-400/40 dark:text-violet-300 dark:hover:bg-violet-500/10">
            <Link href="/pricing">
              <Crown /> Upgrade to Business
            </Link>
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
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE);
  const [rangeKey, setRangeKey] = useState(`${range.from}|${range.to}`);
  // Back to the first page when the period changes (set during render, not in an effect).
  if (rangeKey !== `${range.from}|${range.to}`) {
    setRangeKey(`${range.from}|${range.to}`);
    setPage(1);
  }

  const loading = cats.isLoading || pts.isLoading || cash.isLoading;
  const error = cats.error ?? pts.error ?? cash.error;
  const s = useMemo(() => incomeExpense(cash.data ?? [], pts.data ?? [], cats.data ?? [], range), [cash.data, pts.data, cats.data, range]);
  const ledgerById = useMemo(() => new Map((cats.data ?? []).map((c) => [c.id, c])), [cats.data]);
  const period = describeRange(range, dateFormat);
  const empty = !loading && !s.lines.length && s.accounts.every((a) => !a.transferIn && !a.transferOut);

  const header = (
    <PageHeader
      title={TITLE}
      description={DESCRIPTION}
      actions={<ExportMenu getTables={() => incomeExpenseTables(s, period, date)} filename="totalio-income-expense" heading={`${TITLE} – ${period}`} label="Download" variant="default" disabled={loading || empty} />}
    >
      <DateRangeFilter state={state} range={range} onChange={setState} />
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

  const pageCount = Math.max(1, Math.ceil(s.lines.length / pageSize));
  const shown = s.lines.slice((page - 1) * pageSize, page * pageSize);

  return (
    <>
      {header}
      <SummaryCard s={s} loading={loading} money={money} period={period} />

      {empty ? (
        <EmptyState className="mt-4" icon={Scale} title="Nothing in this period" description={`No money added and no expenses in ${period}. Pick another period above.`} />
      ) : (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <Card>
            <SectionHeader icon={Landmark} title="Accounts" description="Cash in hand and each bank in this period" />
            <CardContent className="p-0">{loading ? <ListSkeleton /> : <AccountsPanel s={s} money={money} />}</CardContent>
          </Card>

          <Card>
            <SectionHeader icon={Tags} title="Ledger-wise expenses" description="Grouped ledgers are worked out from their formulas" />
            <CardContent className="p-0">
              {loading ? (
                <ListSkeleton />
              ) : (
                <ul className="divide-y">
                  {s.ledgers.map((l) => (
                    <li key={l.id} className="flex items-center gap-3 px-4 py-3 sm:px-6">
                      <CategoryIcon icon={l.icon} color={l.color} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="flex min-w-0 items-baseline gap-1.5">
                          <span className="truncate text-sm font-medium">{l.name}</span>
                          <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{l.code}</span>
                        </p>
                        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                          <div className="h-full rounded-full" style={{ width: `${Math.max(2, l.share)}%`, backgroundColor: l.color }} />
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="tabular text-sm font-semibold">{money(l.total)}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {l.share}% · {l.entries} {l.entries === 1 ? "entry" : "entries"}
                        </p>
                      </div>
                    </li>
                  ))}
                  {!s.ledgers.length && <li className="px-6 py-8 text-center text-sm text-muted-foreground">No expenses in this period.</li>}
                  {s.groups.map((g) => (
                    <li key={g.id} className="flex items-center gap-3 bg-primary/[0.03] px-4 py-3 sm:px-6">
                      <CategoryIcon icon={g.icon} color={g.color} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate text-sm font-medium">{g.name}</span>
                          <Calculator className="h-3.5 w-3.5 shrink-0 text-primary" aria-label="Grouped ledger" />
                          <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{g.code}</span>
                        </p>
                        <p className="truncate font-mono text-[11px] text-muted-foreground" title={g.formula}>
                          {g.formula}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="tabular text-sm font-semibold">{g.value === null ? "—" : money(g.value)}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {g.entries} {g.entries === 1 ? "entry" : "entries"}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <SectionHeader icon={ListOrdered} title="All entries" description={`Money added and spent, newest first · ${period}`} />
            <CardContent className="p-0">
              {loading ? (
                <ListSkeleton rows={6} />
              ) : (
                <>
                  <ul className="divide-y">
                    {shown.map((l) => (
                      <EntryRow key={`${l.kind}-${l.id}`} line={l} money={money} date={date} color={ledgerById.get(l.ledgerId)} />
                    ))}
                  </ul>
                  {s.lines.length > PAGE_SIZE && (
                    <Pagination
                      page={page}
                      pageCount={pageCount}
                      pageSize={pageSize}
                      total={s.lines.length}
                      onPage={setPage}
                      onPageSize={(n) => {
                        setPageSize(n);
                        setPage(1);
                      }}
                      sizes={[20, 50, 100]}
                    />
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </>
  );
}

function ListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3 p-4 sm:p-6">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3">
          <Skeleton className="h-8 w-8 rounded-lg" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-1/2" />
            <Skeleton className="h-3 w-1/3" />
          </div>
          <Skeleton className="h-4 w-16" />
        </div>
      ))}
    </div>
  );
}

/** Income, expenses and the net for the period on one gradient card, like the dashboard's balance card. */
function SummaryCard({ s, loading, money, period }: { s: IncomeExpense; loading: boolean; money: (n: number) => string; period: string }) {
  const entries = s.ledgers.reduce((t, l) => t + l.entries, 0);
  const spent = s.income > 0 ? Math.round((s.expenses / s.income) * 100) : s.expenses > 0 ? 100 : 0;
  const healthy = s.net >= 0 && spent < 85;
  return (
    <section
      aria-label="Summary"
      className="relative isolate overflow-hidden rounded-2xl bg-gradient-to-br from-indigo-700 via-violet-600 to-violet-500 p-4 text-white shadow-lg shadow-violet-600/25 xs:p-5 sm:rounded-3xl sm:p-6"
    >
      <div aria-hidden className="pointer-events-none absolute -right-16 -top-24 -z-10 h-64 w-64 rounded-full bg-white/15 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -bottom-28 -left-12 -z-10 h-56 w-56 rounded-full bg-indigo-400/30 blur-3xl" />
      <div className="lg:flex lg:items-end lg:gap-8">
        <div className="min-w-0 lg:flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-[13px] font-medium text-white/85 sm:text-sm">
                {s.net >= 0 ? "Net income" : "Net loss"} <span className="font-normal text-white/65">· {period}</span>
              </p>
              {loading ? (
                <Skeleton className="mt-2.5 h-9 w-44 bg-white/20" />
              ) : (
                <p className={cn("tabular mt-2 truncate text-[30px] font-bold leading-none tracking-tight xs:text-[34px] sm:text-[40px]", s.net < 0 && "text-rose-100")}>{money(s.net)}</p>
              )}
            </div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-inset ring-white/25">
              <Scale className="h-5 w-5" aria-hidden />
            </span>
          </div>
          <div className="mt-4">
            <div className="h-1.5 overflow-hidden rounded-full bg-white/20" role="meter" aria-label="Share of income spent" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, spent)}>
              {!loading && <div className="h-full rounded-full transition-[width] duration-700" style={{ width: `${spent ? Math.max(2, Math.min(100, spent)) : 0}%`, backgroundColor: healthy ? "#86efac" : "#fca5a5" }} />}
            </div>
            <p className="mt-2 flex justify-between gap-3 text-xs text-white/80">
              <span>{loading ? " " : `${spent}% of income spent`}</span>
              {!loading && (
                <span className="truncate">
                  <span className="tabular font-semibold text-white">{money(s.left)}</span> left in accounts
                </span>
              )}
            </p>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:gap-3 lg:mt-0 lg:w-[26rem] lg:shrink-0">
          <Flow icon={ArrowDownLeft} label="Income" value={money(s.income)} sub="Money added" loading={loading} tint="bg-emerald-400/30 text-emerald-50" />
          <Flow
            icon={ArrowUpRight}
            label="Expenses"
            value={money(s.expenses)}
            sub={`${entries} ${entries === 1 ? "entry" : "entries"}`}
            loading={loading}
            tint="bg-rose-400/30 text-rose-50"
          />
        </div>
      </div>
    </section>
  );
}

function Flow({ icon: Icon, label, value, sub, loading, tint }: { icon: React.ComponentType<{ className?: string }>; label: string; value: string; sub: string; loading: boolean; tint: string }) {
  return (
    <div className="min-w-0 rounded-xl bg-white/[0.12] p-3 ring-1 ring-inset ring-white/20 backdrop-blur-sm sm:rounded-2xl sm:p-4">
      <div className="flex items-center gap-2">
        <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full sm:h-8 sm:w-8", tint)}>
          <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden />
        </span>
        <span className="truncate text-xs font-medium text-white/85 sm:text-[13px]">{label}</span>
      </div>
      {loading ? (
        <Skeleton className="mt-2.5 h-6 w-3/4 bg-white/20" />
      ) : (
        <>
          <p className="tabular mt-2 truncate text-lg font-semibold tracking-tight sm:text-xl" title={value}>
            {value}
          </p>
          <p className="truncate text-[11px] text-white/70 sm:text-xs">{sub}</p>
        </>
      )}
    </div>
  );
}

const TONE: Record<Usage["tone"], string> = { ok: "bg-primary", warn: "bg-warning", over: "bg-destructive" };

/** A spent-share bar with "₹x spent" and "y% of ₹z" under it, as on the Account page. */
function UsageBar({ u, money, thin, what = "spent" }: { u: Usage; money: (n: number) => string; thin?: boolean; what?: string }) {
  return (
    <div>
      <div className={cn("overflow-hidden rounded-full bg-muted", thin ? "h-1.5" : "h-2")} role="meter" aria-label="Share spent" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, u.pct)}>
        <div className={cn("h-full rounded-full transition-[width] duration-700", TONE[u.tone])} style={{ width: `${u.used > 0 ? Math.max(2, Math.min(100, u.pct)) : 0}%` }} />
      </div>
      <p className="mt-2 flex justify-between gap-3 text-xs text-muted-foreground">
        <span className="truncate">
          <span className="tabular font-medium text-foreground">{money(u.used)}</span> {what}
        </span>
        <span className={cn("tabular shrink-0", u.tone === "over" && "font-medium text-destructive")}>{u.available > 0 ? `${u.pct}% of ${money(u.available)}` : "Nothing came in"}</span>
      </p>
    </div>
  );
}

/** "Left in accounts" in the Account page's Total Balance style, then cash in hand and each bank with its own bar. */
function AccountsPanel({ s, money }: { s: IncomeExpense; money: (n: number) => string }) {
  if (!s.accounts.length) return <p className="px-6 py-8 text-center text-sm text-muted-foreground">No account had money in this period.</p>;
  return (
    <>
      <div className="mx-4 mb-4 rounded-2xl border bg-gradient-to-br from-primary/[0.06] to-transparent p-4 sm:mx-6 sm:p-5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Wallet className="h-[18px] w-[18px]" aria-hidden />
          </span>
          <p className="truncate text-[13px] font-medium text-muted-foreground">Left in accounts</p>
        </div>
        <p className={cn("tabular mt-4 text-3xl font-semibold leading-none tracking-tight sm:text-[36px]", s.left < 0 && "text-destructive", s.left === 0 && "text-muted-foreground")}>{money(s.left)}</p>
        <div className="mt-4">
          <UsageBar u={totalUsage(s)} money={money} what={s.saved ? "spent + saved" : "spent"} />
        </div>
      </div>
      <ul className="divide-y border-t">
        {s.accounts.map((a) => {
          const moved = a.transferIn - a.transferOut;
          const cashRow = a.sourceType === "CASH";
          const Icon = cashRow ? Wallet : Landmark;
          return (
            <li key={a.key} className="px-4 py-4 sm:px-6">
              <div className="flex items-center gap-3">
                <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-xl", cashRow ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "bg-sky-500/10 text-sky-600 dark:text-sky-400")}>
                  <Icon className="h-[18px] w-[18px]" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{a.label}</p>
                  <p className="tabular truncate text-[11px] text-muted-foreground sm:text-xs">
                    In {money(a.moneyIn)}
                    {moved !== 0 && ` · Transfers ${moved > 0 ? "+" : ""}${money(moved)}`}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className={cn("tabular text-base font-semibold tracking-tight", a.net < 0 && "text-destructive")}>{money(a.net)}</p>
                  <p className="text-[11px] text-muted-foreground">left</p>
                </div>
              </div>
              <div className="mt-3 pl-12">
                <UsageBar u={accountUsage(a)} money={money} thin what={a.saved ? "spent + saved" : "spent"} />
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function EntryRow({ line: l, money, date, color }: { line: StatementLine; money: (n: number) => string; date: (k: string) => string; color?: { icon: string; color: string } }) {
  const inflow = l.moneyIn > 0;
  return (
    <li className="flex items-center gap-3 px-4 py-3 sm:px-6">
      {l.kind === "expense" && color ? (
        <CategoryIcon icon={color.icon} color={color.color} size="sm" />
      ) : (
        <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", l.kind === "income" ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "bg-violet-500/10 text-violet-600 dark:text-violet-400")}>
          {l.kind === "income" ? <ArrowDownLeft className="h-4 w-4" aria-hidden /> : <PiggyBank className="h-4 w-4" aria-hidden />}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{l.particular}</p>
        <p className="truncate text-[11px] text-muted-foreground sm:text-xs">
          {[l.ledger, l.account, date(l.date)].filter(Boolean).join(" · ")}
        </p>
      </div>
      <p className={cn("tabular shrink-0 text-sm font-semibold", inflow ? "text-success" : "text-destructive")}>
        {inflow ? "+" : "−"}
        {money(inflow ? l.moneyIn : l.moneyOut)}
      </p>
    </li>
  );
}
