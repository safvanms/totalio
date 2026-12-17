"use client";

import { useMemo, useState } from "react";
import { addDays, format, startOfWeek } from "date-fns";
import { Card, Skeleton } from "@/components/ui/primitives";
import { useCategories, useExpensePoints } from "@/hooks/use-data";
import { useFormat } from "@/hooks/use-settings";
import { fromDateKey, toDateKey, todayKey } from "@/lib/dates";
import { cn } from "@/lib/utils";

const WEEKS = 22;

/** Less → more. Level 0 = nothing spent. */
const LEVELS = ["bg-muted", "bg-orange-500/20", "bg-orange-500/40", "bg-orange-500/70", "bg-orange-600 dark:bg-orange-500"] as const;

interface Day {
  key: string;
  total: number;
  level: number;
  /** After today: shown as an empty slot */
  future: boolean;
  top: { name: string; amount: number } | null;
}

/**
 * Dashboard: every day of the last 22 weeks as a dot, darker the more was
 * spent. Columns are weeks, rows are days of the week. Hover, tap or use the
 * arrow keys for the day's total and its biggest category.
 */
export function SpendingHeatmap({ className }: { className?: string }) {
  const { money, weekStartsOn } = useFormat();
  const today = todayKey();
  const start = useMemo(() => toDateKey(addDays(startOfWeek(fromDateKey(today), { weekStartsOn }), -7 * (WEEKS - 1))), [today, weekStartsOn]);
  const pts = useExpensePoints({ from: start, to: today });
  const cats = useCategories();
  const [active, setActive] = useState<number | null>(null);

  const data = useMemo(() => {
    const names = new Map((cats.data ?? []).map((c) => [c.id, c.name]));
    const byDay = new Map<string, Map<string, number>>();
    for (const p of pts.data ?? []) {
      const k = p.expenseDate.slice(0, 10);
      const m = byDay.get(k) ?? new Map<string, number>();
      m.set(p.categoryId, (m.get(p.categoryId) ?? 0) + p.amount);
      byDay.set(k, m);
    }

    const days: Day[] = [];
    for (let i = 0; i < WEEKS * 7; i++) {
      const key = toDateKey(addDays(fromDateKey(start), i));
      const m = byDay.get(key);
      let total = 0;
      let top: Day["top"] = null;
      if (m)
        for (const [id, amount] of m) {
          total += amount;
          if (!top || amount > top.amount) top = { name: names.get(id) ?? "Other", amount };
        }
      days.push({ key, total, level: 0, future: key > today, top });
    }

    // Shade by quartiles of the days with spending, so a single big day doesn't wash out the rest.
    const spent = days.filter((d) => d.total > 0).map((d) => d.total).sort((a, b) => a - b);
    const q = (f: number) => spent[Math.min(spent.length - 1, Math.floor(f * spent.length))];
    const [q1, q2, q3] = spent.length ? [q(0.25), q(0.5), q(0.75)] : [0, 0, 0];
    for (const d of days) if (d.total > 0) d.level = d.total <= q1 ? 1 : d.total <= q2 ? 2 : d.total <= q3 ? 3 : 4;

    const past = days.filter((d) => !d.future);
    const total = past.reduce((s, d) => s + d.total, 0);
    const busiest = past.reduce<Day | null>((b, d) => (d.total > 0 && (!b || d.total > b.total) ? d : b), null);
    // Days in a row with spending, up to today (or yesterday, if nothing is in yet today).
    let streak = 0;
    for (let i = past.length - 1 - (past[past.length - 1]?.total ? 0 : 1); i >= 0 && past[i].total > 0; i--) streak++;

    // Month names over the week where a month starts (skipped if too close to the last one).
    const months: { col: number; label: string }[] = [];
    for (let w = 0; w < WEEKS; w++) {
      const week = days.slice(w * 7, w * 7 + 7);
      const first = week.find((d) => d.key.endsWith("-01"))?.key ?? (w === 0 ? week[0].key : null);
      if (!first) continue;
      const label = format(fromDateKey(first), "MMM");
      const last = months[months.length - 1];
      if (!last || w - last.col >= 3) months.push({ col: w, label });
      else if (last.col === 0) months[months.length - 1] = { col: w, label }; // a new month beats the partial first one
    }
    return { days, total, busiest, streak, months };
  }, [pts.data, cats.data, start, today]);

  const loading = pts.isPending || cats.isPending;
  const sel = active !== null ? data.days[active] : null;
  const col = active !== null ? Math.floor(active / 7) : 0;
  const row = active !== null ? active % 7 : 0;
  const lastIndex = data.days.findIndex((d) => d.key === today);
  const order = weekStartsOn === 1 ? "Mon – Sun" : "Sun – Sat";

  const move = (e: React.KeyboardEvent) => {
    const step = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (e.key === "Escape") return setActive(null);
    if (step === undefined) return;
    e.preventDefault();
    setActive((i) => {
      const next = (i ?? lastIndex) + step;
      return next >= 0 && next <= lastIndex ? next : i ?? lastIndex;
    });
  };

  return (
    <Card className={cn("flex min-w-0 flex-col rounded-3xl p-5 animate-fade-in sm:p-6", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-base font-semibold sm:text-lg">Expenses spent</h2>
        <span className="text-sm text-muted-foreground">Last {WEEKS} weeks</span>
      </div>

      {/* Total | busiest day | streak */}
      <div className="mt-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        {loading ? (
          <Skeleton className="h-10 w-44" />
        ) : (
          <p className="min-w-0">
            <span className="tabular text-3xl font-semibold tracking-tight sm:text-4xl">{money(data.total)}</span>
            <span className="text-muted-foreground"> spent</span>
          </p>
        )}
        <dl className="flex gap-6 text-sm">
          <div title={data.busiest ? `${format(fromDateKey(data.busiest.key), "EEE, MMM d")}: ${money(data.busiest.total)}` : undefined}>
            <dt className="text-muted-foreground">Busiest day</dt>
            <dd className="tabular mt-0.5 font-bold">{data.busiest ? money(data.busiest.total, true) : "—"}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Streak</dt>
            <dd className="tabular mt-0.5 font-bold">{data.streak}d</dd>
          </div>
        </dl>
      </div>

      {/* Month labels + dots */}
      <div className="mt-6">
        <div className="relative mb-2 h-4 text-xs text-muted-foreground" aria-hidden>
          {data.months.map((m) => (
            <span key={m.col} className="absolute top-0" style={{ left: `${(m.col / WEEKS) * 100}%` }}>
              {m.label}
            </span>
          ))}
        </div>
        {loading ? (
          <Skeleton className="aspect-[22/7] w-full rounded-xl" />
        ) : (
          <div
            role="group"
            tabIndex={0}
            aria-label={`Spending each day for the last ${WEEKS} weeks. Use the arrow keys to read a day.`}
            onKeyDown={move}
            onFocus={() => setActive((i) => i ?? lastIndex)}
            onBlur={() => setActive(null)}
            onPointerLeave={(e) => e.pointerType === "mouse" && setActive(null)}
            className="relative rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-card"
          >
            <div className="grid grid-flow-col gap-[3px] sm:gap-1" style={{ gridTemplateColumns: `repeat(${WEEKS}, minmax(0, 1fr))`, gridTemplateRows: "repeat(7, minmax(0, 1fr))" }}>
              {data.days.map((d, i) => (
                <span
                  key={d.key}
                  onPointerEnter={() => !d.future && setActive(i)}
                  onClick={() => !d.future && setActive(i)}
                  className={cn(
                    "aspect-square w-full rounded-full transition-transform",
                    d.future ? "invisible" : LEVELS[d.level],
                    active === i && "scale-125 ring-2 ring-foreground ring-offset-1 ring-offset-card",
                  )}
                />
              ))}
            </div>

            {/* Tooltip */}
            {sel && (
              <div
                role="status"
                aria-live="polite"
                className={cn(
                  "pointer-events-none absolute z-20 w-max max-w-[15rem] rounded-xl bg-neutral-900 px-3.5 py-2.5 text-white shadow-xl dark:bg-neutral-800 dark:ring-1 dark:ring-white/10",
                  col < 4 ? "-translate-x-[10%]" : col > WEEKS - 5 ? "-translate-x-[90%]" : "-translate-x-1/2",
                )}
                style={{ left: `${((col + 0.5) / WEEKS) * 100}%`, bottom: `calc(${((7 - row) / 7) * 100}% + 10px)` }}
              >
                <p className="text-sm font-semibold">{format(fromDateKey(sel.key), "EEE, MMM d")}</p>
                <p className="mt-1">
                  <span className="tabular text-xl font-bold">{money(sel.total)}</span>
                  <span className="text-sm text-white/60"> spent</span>
                </p>
                {sel.top && (
                  <p className="mt-0.5 truncate text-sm text-orange-400">
                    {sel.top.name} · <span className="tabular">{money(sel.top.amount)}</span>
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Legend */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>{order}, top to bottom</span>
        <span className="flex items-center gap-1.5" aria-hidden>
          Less
          {LEVELS.map((c) => (
            <span key={c} className={cn("h-3 w-3 rounded-full", c)} />
          ))}
          More
        </span>
      </div>
    </Card>
  );
}
