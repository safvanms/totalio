"use client";

import { useMemo } from "react";
import Link from "next/link";
import { AlertTriangle, Banknote, CalendarClock, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, Skeleton } from "@/components/ui/primitives";
import { CountUp } from "@/components/shared/count-up";
import { useCash, useExpensePoints } from "@/hooks/use-data";
import { useFormat } from "@/hooks/use-settings";
import {
  activeCashWindow,
  cashBalanceSeries,
  cashPosition,
  type CashPosition,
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
    loading: cash.isLoading || (!!cashWindow && pts.isLoading),
    error: cash.error ?? pts.error,
  };
}

function titleOf(p: Extract<CashPosition, { state: "active" }>) {
  const names = [...new Set(p.entries.map((e) => e.title))];
  return names.length <= 2
    ? names.join(" + ")
    : `${names[0]} + ${names.length - 1} more`;
}

/** "Cash in hand" card (spans two grid columns). */
export function CashInHandCard({
  position,
  loading,
  className,
  showDetails = true,
  asOf,
  compact = false,
}: {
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
  const openCash = useDialogs((s) => s.openCash);
  const past = !!asOf && asOf < todayKey();

  const head = (
    <div className="flex items-start justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 sm:h-9 sm:w-9 sm:rounded-xl">
          <Banknote className="h-4 w-4 sm:h-[18px] sm:w-[18px]" />
        </span>
        <p className="truncate text-xs font-medium text-muted-foreground sm:text-[13px]">
          Cash in hand
          {past && <span className="font-normal"> · as of {date(asOf!)}</span>}
        </p>
      </div>
      <Button
        size="xs"
        variant="outline"
        onClick={() => openCash()}
        className="shrink-0"
      >
        <Plus /> Add money
      </Button>
    </div>
  );

  if (compact) {
    const amount = position.state === "active" ? position.cashInHand : null;
    return (
      <Card className={cn("flex flex-col p-3 xs:p-4 sm:p-5", className)}>
        {head}
        <div className="mt-auto pt-3">
          {loading ? (
            <Skeleton className="h-8 w-40 sm:h-9" />
          ) : amount === null ? (
            <p className="text-xl font-semibold tracking-tight text-muted-foreground xs:text-2xl sm:text-[28px]">
              Nothing added
            </p>
          ) : (
            <span
              className={cn(
                "block text-2xl font-semibold leading-none tracking-tight xs:text-[26px] sm:text-[32px]",
                amount === 0 && "text-muted-foreground",
              )}
            >
              <CountUp value={amount} format={(n) => money(n)} />
            </span>
          )}
          {/* The period line, then Details at the end */}
          <p className="mt-2 flex items-center gap-x-1.5 text-[11px] text-muted-foreground sm:text-xs">
            {position.state === "active" && !loading ? (
              <>
                <CalendarClock className="h-3.5 w-3.5 shrink-0" />
                <span className="min-w-0 truncate">
                  <span className="font-medium text-foreground">
                    {titleOf(position)}
                  </span>{" "}
                  · {date(position.from)} – {date(position.to)} ·{" "}
                  {past && position.to <= asOf!
                    ? "period ended"
                    : past
                      ? "in progress"
                      : position.daysLeft <= 1
                        ? "last day"
                        : `${pluralize(position.daysLeft, "day")} left`}
                </span>
              </>
            ) : null}
            <Link
              href="/cash"
              className="ml-auto shrink-0 font-medium text-primary hover:underline"
            >
              Details
            </Link>
          </p>
        </div>
      </Card>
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

/** The amount left, what was spent, and the progress bar. */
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
  const tone = !p
    ? ""
    : p.overspent > 0
      ? "bg-destructive"
      : p.spentShare >= 0.85
        ? "bg-warning"
        : "bg-emerald-500";
  return (
    <Card className={cn("flex flex-col justify-between gap-4 p-4 sm:p-5", className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <Banknote className="h-[18px] w-[18px]" />
          </span>
          <p className="truncate text-[13px] font-medium text-muted-foreground">
            Cash in hand
          </p>
        </div>
        <Button
          size="xs"
          variant="outline"
          onClick={() => openCash()}
          className="shrink-0 md:hidden"
        >
          <Plus /> Add money
        </Button>
      </div>
      {/* Header, amount and progress spread evenly down the card */}
      <div className="contents">
        {loading ? (
          <>
            <Skeleton className="h-9 w-44" />
            <Skeleton className="mt-3 h-2 w-full" />
            <Skeleton className="mt-2.5 h-3 w-1/2" />
          </>
        ) : !p ? (
          <>
            <p className="text-2xl font-semibold tracking-tight text-muted-foreground sm:text-[28px]">
              Nothing added
            </p>
            <p className="mt-1.5 text-xs text-muted-foreground">
              Add your salary or any income to see how much is left to spend.
            </p>
          </>
        ) : (
          <>
            <span
              className={cn(
                "block text-3xl font-semibold leading-none tracking-tight sm:text-[36px]",
                p.cashInHand === 0 && "text-muted-foreground",
              )}
            >
              <CountUp value={p.cashInHand} format={(n) => money(n)} />
            </span>
            <div>
              <div
                className="h-2 overflow-hidden rounded-full bg-muted"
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
              <p className="mt-2 flex justify-between gap-3 text-xs text-muted-foreground">
                <span>
                  <span className="font-medium text-foreground">
                    {money(p.spent)}
                  </span>{" "}
                  spent
                </span>
                <span>
                  {Math.round(p.spentShare * 100)}% of {money(p.added)}
                </span>
              </p>
            </div>
          </>
        )}
      </div>
    </Card>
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
  const perDay = p && p.daysLeft > 0 ? p.cashInHand / p.daysLeft : 0;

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
          </>
        )}
      </div>
    </Card>
  );
}
