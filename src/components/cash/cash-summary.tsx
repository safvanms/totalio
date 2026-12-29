"use client";

import { useMemo } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowDown, ArrowDownLeft, ArrowUp, ArrowUpRight, Banknote, CalendarClock, ChevronRight, PiggyBank, Plus, Wallet } from "lucide-react";
import { Card, Skeleton } from "@/components/ui/primitives";
import { CountUp } from "@/components/shared/count-up";
import { useCash, useExpensePoints, useSavings } from "@/hooks/use-data";
import { useFormat, useSettings } from "@/hooks/use-settings";
import { perDayAfterSavings, savingsSummary } from "@/lib/savings";
import {
  activeCashWindow,
  cashBalanceSeries,
  cashPosition,
  type CashPosition,
  type CashSeriesPoint,
} from "@/lib/cash";
import { todayKey } from "@/lib/dates";
import { cn, pluralize } from "@/lib/utils";
import { useDialogs } from "@/stores/dialog-store";

/**
 * Cash in hand on a day (today by default), with the expenses of its period.
 * For a past day it's the period that covered that day, as it stands now.
 */
export function useCashPosition(asOf?: string) {
  const cash = useCash();
  const now = todayKey();
  const today = asOf && asOf < now ? asOf : now;
  const entries = useMemo(() => cash.data ?? [], [cash.data]);
  const cashWindow = useMemo(
    () => activeCashWindow(entries, today),
    [entries, today],
  );
  const pts = useExpensePoints(
    { from: cashWindow?.from ?? null, to: cashWindow?.to ?? null },
    { enabled: !!cashWindow },
  );
  const points = useMemo(
    () => (cashWindow ? (pts.data ?? []) : []),
    [cashWindow, pts.data],
  );
  const position: CashPosition = useMemo(
    () => cashPosition(entries, points, today),
    [entries, points, today],
  );
  const series = useMemo(
    () => cashBalanceSeries(position, points, today),
    [position, points, today],
  );
  return {
    asOf: today,
    position,
    series,
    entries,
    /** Expenses of the active period (for the per-account balances) */
    points,
    loading: cash.isLoading || (!!cashWindow && pts.isLoading),
    error: cash.error ?? pts.error,
  };
}

function titleOf(p: Extract<CashPosition, { state: "active" }>) {
  const names = [...new Set(p.entries.filter((e) => !e.transferId).map((e) => e.title))];
  return names.length <= 2
    ? names.join(" + ")
    : `${names[0]} + ${names.length - 1} more`;
}

/** Small line chart of the daily balance, drawn in white for the gradient card. */
function Sparkline({
  values,
  className,
  muted = false,
  color = "white",
}: {
  values: number[];
  /** Line and fill color. */
  color?: string;
  className?: string;
  /** Decorative only (no real data yet): fainter. */
  muted?: boolean;
}) {
  const w = 200;
  const h = 80;
  const pad = 4;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [
    pad + (i / (values.length - 1)) * (w - pad * 2),
    pad + (1 - (v - min) / span) * (h - pad * 2),
  ]);
  // Smooth curve through the points (Catmull-Rom as cubic Béziers).
  const f = (n: number) => n.toFixed(1);
  let line = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i - 1] ?? pts[i];
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[i + 1];
    const [x3, y3] = pts[i + 2] ?? pts[i + 1];
    const t = 6; // higher = tighter curve
    line += ` C${f(x1 + (x2 - x0) / t)} ${f(y1 + (y2 - y0) / t)} ${f(x2 - (x3 - x1) / t)} ${f(y2 - (y3 - y1) / t)} ${f(x2)} ${f(y2)}`;
  }
  const area = `${line} L${pts[pts.length - 1][0].toFixed(1)} ${h} L${pts[0][0].toFixed(1)} ${h} Z`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className={className} aria-hidden>
      <defs>
        <linearGradient id="cash-spark-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={muted ? 0.12 : 0.22} />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill="url(#cash-spark-fill)" />
      <path
        d={line}
        fill="none"
        stroke={color}
        strokeOpacity={muted ? 0.5 : 0.75}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/**
 * The purple balance card's surface, the same as the app's (mobile HeroGradient): the brand
 * gradient, one soft light in the top-right corner and a hairline inner border. No blur
 * (Safari paints boxes behind text under one) and no extra colours.
 */
const HERO_CARD =
  "relative isolate overflow-hidden rounded-2xl bg-[linear-gradient(135deg,#4338ca_0%,#6d3df2_55%,#8b5cf6_100%)] text-white shadow-[0_18px_36px_-18px_rgba(76,29,149,0.65)] ring-1 ring-inset ring-white/15 sm:rounded-3xl";

function HeroGlow() {
  return <div aria-hidden className="pointer-events-none absolute -right-24 -top-28 -z-10 h-72 w-72 rounded-full bg-[radial-gradient(closest-side,rgba(255,255,255,0.22),rgba(255,255,255,0.06)_60%,transparent)]" />;
}

/** "Details ›": a small frosted pill, so it reads as tappable. */
function DetailsPill() {
  return (
    <Link
      href="/cash"
      className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-white/15 py-1 pl-3 pr-2 text-xs font-semibold text-white ring-1 ring-inset ring-white/20 transition-colors hover:bg-white/25"
    >
      Details <ChevronRight className="h-3.5 w-3.5" aria-hidden />
    </Link>
  );
}

/** The dashboard's balance card before any money is added: a ₹0, one line of help and an Add money button. */
function EmptyBalanceCard({ ended, past, className }: { ended: boolean; past: string | null; className?: string }) {
  const { money } = useFormat();
  const { openCash } = useDialogs();
  return (
    <div
      className={cn(
        HERO_CARD,
        "flex flex-col px-4 py-3.5 xs:px-5 xs:py-4 sm:px-6 sm:py-5",
        className,
      )}
    >
      <HeroGlow />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-[13px] font-medium text-white/85 sm:text-sm">
            Total Balance
            {past && <span className="font-normal text-white/70"> · as of {past}</span>}
          </p>
          <p className="mt-2 text-[26px] font-bold leading-none tracking-tight text-white/90 xs:text-[30px] sm:text-[34px]">{money(0)}</p>
        </div>
        <span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-inset ring-white/20 sm:h-12 sm:w-12">
          <Wallet className="h-5 w-5 sm:h-6 sm:w-6" />
        </span>
      </div>
      <p className="mt-2.5 max-w-sm text-[13px] leading-snug text-white/75 sm:text-sm">
        {ended
          ? "Your last period has ended. Add money for this one to see what's left."
          : "Add your salary, cash or bank balance to see what's left to spend."}
      </p>
      <div className="mt-auto flex items-center justify-between gap-3 pt-3.5">
        <button
          type="button"
          onClick={() => openCash()}
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-4 text-[13px] font-semibold text-violet-700 shadow-[0_6px_16px_-6px_rgba(30,10,80,0.5)] transition hover:-translate-y-px hover:bg-white/95"
        >
          <Plus className="h-4 w-4" /> Add money
        </button>
        <DetailsPill />
      </div>
    </div>
  );
}

/** "Total Balance" card (spans two grid columns). */
export function CashInHandCard({
  position,
  loading,
  className,
  showDetails = true,
  asOf,
  compact = false,
  series,
}: {
  /** Daily balance for the sparkline (compact card only). */
  series?: CashSeriesPoint[];
  position: CashPosition;
  loading?: boolean;
  className?: string;
  /** Link to the Cash page (hidden when already on it). */
  showDetails?: boolean;
  /** The day shown, when it's in the past (from the dashboard's date range). */
  asOf?: string;
  /** Dashboard: just the amount and a Details link, the same height as the other cards. */
  compact?: boolean;
}) {
  const { money, date } = useFormat();
  const past = !!asOf && asOf < todayKey();

  const head = (
    <div className="flex min-w-0 items-center gap-2.5">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 sm:h-9 sm:w-9 sm:rounded-xl">
        <Banknote className="h-4 w-4 sm:h-[18px] sm:w-[18px]" />
      </span>
      <p className="truncate text-xs font-medium text-muted-foreground sm:text-[13px]">
        Total Balance
        {past && <span className="font-normal"> · as of {date(asOf!)}</span>}
      </p>
    </div>
  );

  if (compact) {
    const amount = position.state === "active" ? position.cashInHand : null;
    const leftShare =
      position.state === "active" ? Math.round((1 - position.spentShare) * 100) : null;
    // Half or more left: light green; less (or overspent): light red.
    const healthy =
      position.state !== "active" ||
      (position.overspent === 0 && (leftShare ?? 0) >= 50);
    const toneColor = healthy ? "#86efac" : "#fca5a5"; // green-300 / red-300
    if (!loading && amount === null) {
      return <EmptyBalanceCard ended={position.state === "inactive"} past={past ? date(asOf!) : null} className={className} />;
    }
    return (
      <div
        className={cn(
          HERO_CARD,
          "flex flex-col gap-2 px-4 py-3.5 xs:px-5 xs:py-4 sm:px-6 sm:py-5",
          className,
        )}
      >
        <HeroGlow />
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-[13px] font-medium text-white/85 sm:text-sm">
              Total Balance
              {past && <span className="font-normal text-white/70 "> · as of {date(asOf!)}</span>}
            </p>
            <div className="mt-2">
              {loading ? (
                <Skeleton className="h-8 w-36 bg-white/20 sm:h-9" />
              ) : amount === null ? (
                <p className="text-xl font-semibold tracking-tight text-white/80 xs:text-2xl sm:text-[26px]">
                  Nothing added
                </p>
              ) : (
                <span className="block text-[26px] font-bold leading-none tracking-tight xs:text-[30px] sm:text-[34px]">
                  <CountUp value={amount} format={(n) => money(n)} />
                </span>
              )}
            </div>
          </div>
          <Sparkline
            values={
              series && series.length > 1
                ? series.map((s) => s.total)
                : // Not enough days yet: a soft decorative wave
                  [3, 5, 4, 7, 6, 9, 7, 11, 10, 13]
            }
            muted={!series || series.length < 2}
            color={toneColor}
            className="h-12 w-24 shrink-0 xs:w-28 sm:h-12 sm:w-36"
          />
        </div>
        {/* Where the period's money went: a thin bar and the three amounts */}
        {position.state === "active" && !loading && (
          <div className="mt-1.5">
            <div className="h-1.5 overflow-hidden rounded-full bg-white/20" aria-hidden>
              <div
                className="h-full rounded-full transition-[width] duration-700 ease-out"
                style={{ width: `${Math.min(100, Math.round(position.spentShare * 100))}%`, backgroundColor: toneColor }}
              />
            </div>
            <dl className="mt-2.5 grid grid-cols-3 gap-2 text-white">
              {[
                { label: "Added", value: position.added, icon: ArrowDownLeft },
                { label: "Spent", value: position.spent, icon: ArrowUpRight },
                { label: "Saved", value: position.saved, icon: PiggyBank },
              ].map((r) => (
                <div key={r.label} className="min-w-0 rounded-xl bg-white/10 px-2.5 py-2 ring-1 ring-inset ring-white/15 sm:rounded-2xl sm:px-3">
                  <dt className="flex items-center gap-1 text-[11px] font-medium text-white/75">
                    <r.icon className="h-3 w-3 shrink-0" aria-hidden />
                    {r.label}
                  </dt>
                  <dd className="tabular mt-0.5 truncate text-[13px] font-semibold xs:text-sm sm:text-[15px]">{money(r.value || 0)}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
        {/* "% left" on the left, Details at the end of the same line */}
        <div className="mt-auto flex items-center justify-between gap-3 pt-2.5">
          {leftShare !== null && !loading ? (
            <p
              className="flex min-w-0 items-center gap-1 truncate rounded-full bg-black/10 px-2.5 py-1 text-xs font-semibold sm:text-[13px]"
              style={{ color: toneColor }}
            >
              {position.state === "active" && position.overspent > 0 ? (
                <>
                  <ArrowDown className="h-3.5 w-3.5 shrink-0" /> {money(position.overspent)} overspent
                </>
              ) : (
                <>
                  <ArrowUp className="h-3.5 w-3.5 shrink-0" /> {leftShare}% left
                </>
              )}
            </p>
          ) : (
            <span />
          )}
          <DetailsPill />
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <Card className={cn("p-3 xs:p-4 sm:p-5", className)}>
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
      <Card className={cn("p-3 xs:p-4 sm:p-5", className)}>
        {head}
        <p className="mt-2 text-lg font-semibold tracking-tight text-muted-foreground xs:text-xl sm:text-2xl">
          Nothing added
        </p>
        <p className="mt-1 text-[11px] text-muted-foreground sm:text-xs">
          {past
            ? "No money was added for this period."
            : upcoming
              ? `${upcoming.title} (${money(upcoming.amount)}) starts on ${date(upcoming.startDate)}.`
              : position.state === "inactive"
                ? "No money added for the current period. Add your salary or any income to track what's left to spend."
                : "Add your salary or any income to see how much you have left to spend."}
        </p>
      </Card>
    );
  }

  const p = position;
  const tone =
    p.overspent > 0
      ? "bg-destructive"
      : p.spentShare >= 0.85
        ? "bg-warning"
        : "bg-emerald-500";
  return (
    <Card className={cn("p-3 xs:p-4 sm:p-5", className)}>
      {head}
      <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span
          className={cn(
            "text-xl font-semibold tracking-tight xs:text-2xl sm:text-[28px]",
            p.cashInHand === 0 && "text-muted-foreground",
          )}
        >
          <CountUp value={p.cashInHand} format={(n) => money(n)} />
        </span>
        <span className="text-xs text-muted-foreground sm:text-[13px]">
          left of {money(p.added)} · {money(p.spent)} spent
          {p.saved > 0 ? ` · ${money(p.saved)} saved` : ""}
        </span>
      </div>
      <div
        className="mt-3 h-2 overflow-hidden rounded-full bg-muted"
        role="meter"
        aria-label="Share of cash spent"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(p.spentShare * 100)}
      >
        <div
          className={cn(
            "h-full rounded-full transition-[width] duration-700",
            tone,
          )}
          style={{ width: `${Math.max(2, p.spentShare * 100)}%` }}
        />
      </div>
      <p className="mt-2 flex flex-wrap items-center gap-x-1.5 text-[11px] text-muted-foreground sm:text-xs">
        <CalendarClock className="h-3.5 w-3.5 shrink-0" />
        <span className="font-medium text-foreground">{titleOf(p)}</span>
        <span>
          · {date(p.from)} – {date(p.to)} ·{" "}
          {past && p.to <= asOf!
            ? "period ended"
            : past
              ? "in progress"
              : p.daysLeft <= 1
                ? "last day"
                : `${pluralize(p.daysLeft, "day")} left`}
        </span>
        {showDetails && (
          <Link
            href="/cash"
            className="ml-auto font-medium text-primary hover:underline"
          >
            Details
          </Link>
        )}
      </p>
    </Card>
  );
}

/** Shown only when spending exceeds the cash added for the period. */
export function OverspentCard({
  position,
  className,
}: {
  position: CashPosition;
  className?: string;
}) {
  const { money } = useFormat();
  if (position.state !== "active" || position.overspent <= 0) return null;
  return (
    <Card
      className={cn(
        "border-destructive/30 bg-destructive/[0.04] p-3 xs:p-4 sm:p-5",
        className,
      )}
      role="status"
    >
      <div className="flex items-start justify-between gap-2 sm:gap-3">
        <p className="min-w-0 text-xs font-medium leading-snug text-destructive sm:text-[13px]">
          Overspent
        </p>
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-destructive/10 text-destructive xs:h-8 xs:w-8 sm:h-9 sm:w-9 sm:rounded-xl">
          <AlertTriangle className="h-3.5 w-3.5 xs:h-4 xs:w-4 sm:h-[18px] sm:w-[18px]" />
        </span>
      </div>
      <div className="mt-1 text-lg font-semibold tracking-tight text-destructive xs:text-xl sm:-mt-1 sm:text-2xl">
        <CountUp value={position.overspent} format={(n) => money(n)} />
      </div>
      <p className="mt-0.5 text-[11px] text-muted-foreground sm:mt-1 sm:text-xs">
        spent beyond the {money(position.added)} added for this period
      </p>
    </Card>
  );
}

/* Cash page: two cards side by side ------------------------------------------ */

/**
 * Account page: the total left across every account, centred on a light glass
 * card with a green wallet tab on its top edge, Add money, and a pill with how
 * much of what was added is spent and left.
 */
export function CashAmountCard({
  position,
  loading,
  className,
}: {
  position: CashPosition;
  loading?: boolean;
  className?: string;
}) {
  const { money } = useFormat();
  const openCash = useDialogs((s) => s.openCash);
  const p = position.state === "active" ? position : null;
  const pct = p ? Math.min(100, Math.round(p.spentShare * 100)) : 0;
  return (
    <section
      aria-label="Total Balance"
      className={cn(
        // Glass look without a backdrop blur (Safari paints white boxes behind text under one).
        "relative isolate mt-5 rounded-3xl border border-white/80 bg-white/75 px-4 pb-4 pt-14 text-center sm:px-6 sm:pb-5 sm:pt-9",
        "shadow-[0_18px_40px_-24px_rgba(16,94,64,0.45),inset_0_1px_0_rgba(255,255,255,0.95)]",
        "dark:border-white/[0.09] dark:bg-white/[0.05] dark:shadow-[0_18px_40px_-16px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.12)]",
        className,
      )}
    >
      {/* Soft green in two corners, under the glass */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-[inherit]">
        <div className="absolute -left-20 -top-20 h-56 w-56 rounded-full bg-[radial-gradient(closest-side,rgba(110,231,183,0.55),transparent)] dark:bg-[radial-gradient(closest-side,rgba(16,185,129,0.22),transparent)]" />
        <div className="absolute -bottom-20 -right-16 h-56 w-56 rounded-full bg-[radial-gradient(closest-side,rgba(110,231,183,0.6),transparent)] dark:bg-[radial-gradient(closest-side,rgba(16,185,129,0.22),transparent)]" />
      </div>

      {/* The wallet tab, half over the top edge */}
      <span
        aria-hidden
        className="absolute left-1/2 top-0 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-2xl bg-emerald-200 text-emerald-800 shadow-[0_8px_18px_-8px_rgba(16,94,64,0.55)] ring-4 ring-white dark:bg-emerald-500/30 dark:text-emerald-200 dark:ring-background"
      >
        <Wallet className="h-5 w-5" />
      </span>

      <button
        type="button"
        onClick={() => openCash()}
        className="absolute right-3 top-3 inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-3.5 text-[13px] font-semibold text-primary shadow-[0_8px_20px_-10px_rgba(91,33,182,0.5)] ring-1 ring-black/[0.04] transition hover:-translate-y-px md:hidden dark:bg-card dark:ring-white/10"
      >
        <Plus className="h-4 w-4" aria-hidden /> Add money
      </button>

      <p className="flex items-center justify-center gap-3 text-sm font-medium text-muted-foreground sm:text-[15px]">
        <span aria-hidden className="h-px w-10 bg-gradient-to-l from-foreground/25 to-transparent sm:w-24" />
        Total Balance
        <span aria-hidden className="h-px w-10 bg-gradient-to-r from-foreground/25 to-transparent sm:w-24" />
      </p>

      {loading ? (
        <Skeleton className="mx-auto mt-2 h-10 w-44" />
      ) : p ? (
        <span className={cn("tabular mt-1 inline-block whitespace-nowrap text-[34px] font-bold leading-tight tracking-tight text-emerald-800 sm:text-[42px] dark:text-emerald-400", p.cashInHand < 0 && "text-destructive dark:text-destructive")}>
          <CountUp value={p.cashInHand} format={(n) => money(n)} />
        </span>
      ) : (
        <p className="mt-1 text-2xl font-semibold tracking-tight text-muted-foreground">Nothing added</p>
      )}

      {loading ? (
        <Skeleton className="mx-auto mt-3 h-10 w-64 rounded-full" />
      ) : p ? (
        <div
          role="meter"
          aria-label="Share of cash spent"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          className="mx-auto mt-3 flex w-full max-w-[19rem] items-center rounded-full bg-violet-100/60 py-1.5 ring-1 ring-inset ring-white/70 dark:bg-white/[0.06] dark:ring-white/10"
        >
          <span className={cn("flex flex-1 items-center justify-center gap-2 text-[13px] font-semibold sm:text-sm", p.overspent > 0 && "text-destructive")}>
            <span aria-hidden className="flex h-7 w-7 items-center justify-center rounded-full bg-violet-200/80 text-primary dark:bg-violet-500/25">
              <ArrowUpRight className="h-4 w-4" />
            </span>
            {p.overspent > 0 ? `${money(p.overspent)} over` : `${pct}% spent`}
          </span>
          <span aria-hidden className="h-6 w-px bg-foreground/10" />
          <span className="flex flex-1 items-center justify-center gap-2 text-[13px] font-semibold sm:text-sm">
            <span aria-hidden className="flex h-7 w-7 items-center justify-center rounded-full bg-violet-200/80 text-primary dark:bg-violet-500/25">
              <ArrowDownLeft className="h-4 w-4" />
            </span>
            {Math.max(0, 100 - pct)}% left
          </span>
        </div>
      ) : (
        <p className="mt-2 text-xs text-muted-foreground">Add your salary or any income to see how much is left to spend.</p>
      )}
    </section>
  );
}

/** The period the cash counts for: what's in it, dates, days left and a daily budget. */
export function CashPeriodCard({
  position,
  loading,
  className,
}: {
  position: CashPosition;
  loading?: boolean;
  className?: string;
}) {
  const { money, date } = useFormat();
  const p = position.state === "active" ? position : null;
  const upcoming = position.state === "inactive" ? position.upcoming : null;
  const lastEnded = position.state === "inactive" ? position.lastEnded : null;
  const hold = useSavingsHold();
  const perDay = p && p.daysLeft > 0 ? perDayAfterSavings(p.cashInHand, p.daysLeft, hold) : 0;

  return (
    <Card className={cn("flex flex-col p-4 sm:p-5", className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <CalendarClock className="h-[18px] w-[18px]" />
          </span>
          <p className="truncate text-[13px] font-medium text-muted-foreground">
            Period details
          </p>
        </div>
        {p && (
          <span className="shrink-0 rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
            {p.daysLeft <= 1
              ? "Last day"
              : `${pluralize(p.daysLeft, "day")} left`}
          </span>
        )}
      </div>
      <div className="mt-auto pt-4">
        {loading ? (
          <>
            <Skeleton className="h-5 w-40" />
            <Skeleton className="mt-2 h-3 w-56" />
            <Skeleton className="mt-4 h-10 w-full" />
          </>
        ) : !p ? (
          <p className="text-sm text-muted-foreground">
            {upcoming
              ? `${upcoming.title} (${money(upcoming.amount)}) starts on ${date(upcoming.startDate)}.`
              : lastEnded
                ? `The last period (${lastEnded.title}) ended on ${date(lastEnded.endDate)}. Add money for the current period.`
                : "No period yet. Add money with the dates it should last, e.g. this month's salary."}
          </p>
        ) : (
          <>
            <p className="truncate text-base font-semibold">{titleOf(p)}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {date(p.from)} – {date(p.to)}
            </p>
            <dl className="mt-4 grid grid-cols-3 gap-2 rounded-lg bg-muted/50 px-3 py-1.5 text-center">
              <div className="min-w-0">
                <dt className="text-[11px] text-muted-foreground">Added</dt>
                <dd className="truncate text-sm font-semibold">
                  {money(p.added)}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-[11px] text-muted-foreground">Spent</dt>
                <dd
                  className={cn(
                    "truncate text-sm font-semibold",
                    p.overspent > 0 && "text-destructive",
                  )}
                >
                  {money(p.spent)}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-[11px] text-muted-foreground">
                  Per day left
                </dt>
                <dd className="truncate text-sm font-semibold">
                  {money(perDay)}
                </dd>
              </div>
            </dl>
            {(p.saved > 0 || hold > 0) && (
              <p className="mt-2 text-xs text-muted-foreground">
                {p.saved > 0 ? `${money(p.saved)} put into Savings this period. ` : ""}
                {hold > 0 ? `${money(hold)} still to save this month is kept out of the daily amount.` : ""}
              </p>
            )}
          </>
        )}
      </div>
    </Card>
  );
}

/** Still to put into Savings this month, when that is kept out of daily spending (Budgets › Savings); else 0. */
export function useSavingsHold(): number {
  const { data: savings } = useSavings();
  const { data: cash } = useCash();
  const settings = useSettings();
  return useMemo(() => {
    if (!settings.dashboard.holdSavings || !savings?.length) return 0;
    return savingsSummary(savings, cash ?? [], todayKey()).monthLeft;
  }, [savings, cash, settings.dashboard.holdSavings]);
}
