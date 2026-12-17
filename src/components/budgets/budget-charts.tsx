"use client";

import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, Area, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useFormat } from "@/hooks/use-settings";
import { AXIS_LINE, AXIS_TICK, ChartEmpty, ChartTooltip, GRID_STROKE, LegendRow, OTHER_COLOR, PRIMARY } from "@/components/charts";
import { monthLabel, type MonthResult, type OverviewPoint, type PacePoint } from "@/lib/budget";
import { cn } from "@/lib/utils";

const NEUTRAL = "hsl(var(--chart-axis))";
const DANGER = "hsl(var(--destructive))";
const WARN = "hsl(var(--warning))";
const cursorFill = { fill: "hsl(var(--muted))", opacity: 0.6 };

/**
 * This month, day by day: spending so far against the even pace that lands
 * exactly on the budget, with the projection to the month end.
 */
export function PaceChart({ series, limit, projected, className }: { series: PacePoint[]; limit: number; projected: number; className?: string }) {
  const { money, date } = useFormat();
  if (!series.length) return <ChartEmpty message="Nothing to show for this month yet" className="h-[220px] sm:h-[220px]" />;
  const overPace = projected > limit;
  const hasProjection = series.some((p) => p.projected !== null);
  return (
    <div className={cn("min-w-0", className)}>
      <div className="h-[220px] w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={series} margin={{ top: 12, right: 8, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="budget-spent" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={PRIMARY} stopOpacity={0.28} />
                <stop offset="100%" stopColor={PRIMARY} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke={GRID_STROKE} />
            <XAxis dataKey="label" tick={AXIS_TICK} axisLine={AXIS_LINE} tickLine={false} minTickGap={14} interval="preserveStartEnd" />
            <YAxis tick={AXIS_TICK} axisLine={false} tickLine={false} width={56} tickFormatter={(v: number) => money(v, true)} domain={[0, (max: number) => Math.max(max, limit) * 1.08]} />
            <Tooltip
              cursor={{ stroke: NEUTRAL, strokeDasharray: "3 3" }}
              content={
                <ChartTooltip
                  valueFormatter={(v) => money(v)}
                  labelFormatter={(_l, payload) => {
                    const day = payload?.[0]?.payload?.day as string | undefined;
                    return day ? date(day) : "";
                  }}
                />
              }
            />
            <ReferenceLine y={limit} stroke={DANGER} strokeDasharray="4 4" strokeWidth={1.5} ifOverflow="extendDomain" label={{ value: "Budget", position: "insideTopLeft", fill: "hsl(var(--muted-foreground))", fontSize: 11 }} />
            <Line type="linear" dataKey="pace" name="Even pace" stroke={NEUTRAL} strokeWidth={1.5} strokeDasharray="5 4" dot={false} activeDot={false} isAnimationActive={false} />
            {hasProjection && (
              <Line type="linear" dataKey="projected" name="Projected" stroke={overPace ? WARN : NEUTRAL} strokeWidth={2} strokeDasharray="2 4" dot={false} activeDot={{ r: 4 }} connectNulls={false} />
            )}
            <Area type="monotone" dataKey="spent" name="Spent so far" stroke={PRIMARY} strokeWidth={2} fill="url(#budget-spent)" dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "hsl(var(--chart-surface))" }} connectNulls={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <LegendRow
        items={[
          { label: "Spent so far", color: PRIMARY },
          { label: "Even pace", color: NEUTRAL },
          ...(hasProjection ? [{ label: "Projected", color: overPace ? WARN : NEUTRAL }] : []),
          { label: "Budget", color: DANGER },
        ]}
      />
    </div>
  );
}

/**
 * Detail panel: spending so far this month, day by day, on a scale up to the
 * budget, with the latest total called out at the end of the line.
 */
export function MonthlyOverviewChart({ series, limit, className }: { series: PacePoint[]; limit: number; className?: string }) {
  const { money, date } = useFormat();
  const data = series.filter((p) => p.spent !== null);
  if (!data.length) return <ChartEmpty message="Nothing to show for this month yet" className="h-[220px] sm:h-[220px]" />;
  const last = data[data.length - 1];
  const top = Math.max(limit, ...data.map((p) => p.spent ?? 0)) || 1;
  const yTicks = [0, top / 2, top];
  // Days 1, 5, 10, 15… and the last one.
  const xTicks = data.map((p) => p.label).filter((l, i) => i === 0 || i === data.length - 1 || +l % 5 === 0);
  const bubble = money(last.spent ?? 0);
  const bw = bubble.length * 7.2 + 20;

  return (
    <div className={cn("h-[220px] w-full min-w-0", className)}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 34, right: 26, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="budget-month" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={PRIMARY} stopOpacity={0.22} />
              <stop offset="100%" stopColor={PRIMARY} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke={GRID_STROKE} strokeDasharray="4 4" />
          <XAxis dataKey="label" ticks={xTicks} interval={0} tick={AXIS_TICK} axisLine={AXIS_LINE} tickLine={false} />
          <YAxis ticks={yTicks} domain={[0, top]} tick={AXIS_TICK} axisLine={false} tickLine={false} width={48} tickFormatter={(v: number) => money(v, true)} />
          <Tooltip
            cursor={{ stroke: NEUTRAL, strokeDasharray: "3 3" }}
            content={
              <ChartTooltip
                valueFormatter={(v) => money(v)}
                labelFormatter={(_l, payload) => {
                  const day = payload?.[0]?.payload?.day as string | undefined;
                  return day ? date(day) : "";
                }}
              />
            }
          />
          <ReferenceLine x={last.label} stroke={GRID_STROKE} strokeWidth={1.5} />
          <Area
            type="monotone"
            dataKey="spent"
            name="Spent so far"
            stroke={PRIMARY}
            strokeWidth={2.5}
            fill="url(#budget-month)"
            activeDot={{ r: 4, strokeWidth: 2, stroke: "hsl(var(--chart-surface))" }}
            dot={(p: { cx?: number; cy?: number; index?: number }) =>
              p.index === data.length - 1 && p.cx != null && p.cy != null ? (
                <g key="last">
                  <rect x={p.cx - bw + 22} y={p.cy - 40} width={bw} height={26} rx={13} fill="hsl(var(--primary) / 0.12)" />
                  <text x={p.cx - bw / 2 + 22} y={p.cy - 22.5} textAnchor="middle" fontSize={12.5} fontWeight={700} fill="hsl(var(--foreground))">
                    {bubble}
                  </text>
                  <circle cx={p.cx} cy={p.cy} r={5.5} fill={PRIMARY} stroke="hsl(var(--chart-surface))" strokeWidth={2} />
                </g>
              ) : (
                <g key={p.index} />
              )
            }
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Earlier months against the budget: bars are spending (over-budget months marked), the line is the limit. */
export function HistoryChart({ history, current, className }: { history: MonthResult[]; current?: { label: string; spent: number; limit: number; over: boolean }; className?: string }) {
  const { money } = useFormat();
  const data = [
    ...history.map((h) => ({ label: h.label, month: h.month, spent: h.spent, limit: h.limit, over: h.over, before: h.beforeStart })),
    ...(current ? [{ label: current.label, month: "", spent: current.spent, limit: current.limit, over: current.over, before: false }] : []),
  ];
  if (!data.length || data.every((d) => d.spent === 0)) return <ChartEmpty message="No earlier months to compare yet" className="h-[200px] sm:h-[200px]" />;
  const anyOver = data.some((d) => d.over);
  return (
    <div className={cn("min-w-0", className)}>
      <div className="h-[200px] w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={GRID_STROKE} />
            <XAxis dataKey="label" tick={AXIS_TICK} axisLine={AXIS_LINE} tickLine={false} />
            <YAxis tick={AXIS_TICK} axisLine={false} tickLine={false} width={56} tickFormatter={(v: number) => money(v, true)} />
            <Tooltip
              cursor={cursorFill}
              content={
                <ChartTooltip
                  valueFormatter={(v) => money(v)}
                  footer={(p) => {
                    const row = p[0]?.payload as { over?: boolean; before?: boolean; spent?: number; limit?: number } | undefined;
                    if (!row) return null;
                    const diff = (row.spent ?? 0) - (row.limit ?? 0);
                    return (
                      <span className={cn("font-medium", row.over ? "text-destructive" : "text-success")}>
                        {row.over ? `Overspent ${money(diff)}` : `${money(-diff)} under`}
                        {row.before && <span className="block font-normal text-muted-foreground">Before the budget started</span>}
                      </span>
                    );
                  }}
                />
              }
            />
            <Bar dataKey="spent" name="Spent" radius={[4, 4, 0, 0]} maxBarSize={30}>
              {data.map((d, i) => (
                <Cell key={i} fill={d.over ? DANGER : PRIMARY} fillOpacity={d.before ? 0.45 : 1} />
              ))}
            </Bar>
            <Line type="stepAfter" dataKey="limit" name="Budget" stroke={NEUTRAL} strokeWidth={2} strokeDasharray="5 4" dot={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <LegendRow items={[{ label: "Spent", color: PRIMARY }, ...(anyOver ? [{ label: "Overspent", color: DANGER }] : []), { label: "Budget", color: NEUTRAL }]} />
    </div>
  );
}

/** All category budgets together: budgeted vs spent per month. */
export function OverviewChart({ data }: { data: OverviewPoint[] }) {
  const { money } = useFormat();
  if (!data.length || data.every((d) => d.budgeted === 0 && d.spent === 0)) return <ChartEmpty message="Budgets will show here month by month" />;
  return (
    <div className="min-w-0 space-y-3">
      <div className="h-[240px] w-full min-w-0 sm:h-[260px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={2}>
            <CartesianGrid vertical={false} stroke={GRID_STROKE} />
            <XAxis dataKey="label" tick={AXIS_TICK} axisLine={AXIS_LINE} tickLine={false} />
            <YAxis tick={AXIS_TICK} axisLine={false} tickLine={false} width={56} tickFormatter={(v: number) => money(v, true)} />
            <Tooltip
              cursor={cursorFill}
              content={
                <ChartTooltip
                  valueFormatter={(v) => money(v)}
                  labelFormatter={(_l, p) => monthLabel(String(p?.[0]?.payload?.month ?? ""), true)}
                  footer={(p) => {
                    const row = p[0]?.payload as OverviewPoint | undefined;
                    if (!row || !row.budgeted) return null;
                    const d = row.spent - row.budgeted;
                    return (
                      <span className={cn("font-medium", d > 0 ? "text-destructive" : "text-success")}>
                        {d > 0 ? `Overspent ${money(d)}` : `${money(-d)} under`}
                        {row.estimated && <span className="block font-normal text-muted-foreground">Before your budgets started: compared with today&apos;s amounts</span>}
                      </span>
                    );
                  }}
                />
              }
            />
            <Bar dataKey="budgeted" name="Budgeted" fill={OTHER_COLOR} radius={[4, 4, 0, 0]} maxBarSize={26}>
              {data.map((d, i) => (
                <Cell key={i} fillOpacity={d.estimated ? 0.25 : 0.6} />
              ))}
            </Bar>
            <Bar dataKey="spent" name="Spent" radius={[4, 4, 0, 0]} maxBarSize={26}>
              {data.map((d, i) => (
                <Cell key={i} fill={d.budgeted && d.spent > d.budgeted ? DANGER : PRIMARY} fillOpacity={d.estimated ? 0.55 : 1} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <LegendRow items={[{ label: "Budgeted", color: OTHER_COLOR }, { label: "Spent", color: PRIMARY }, ...(data.some((d) => d.budgeted && d.spent > d.budgeted) ? [{ label: "Overspent", color: DANGER }] : [])]} />
      {data.some((d) => d.estimated) && <p className="text-[11px] text-muted-foreground">Faded months are before your budgets started, compared with today&apos;s amounts.</p>}
    </div>
  );
}

/** Half-ring gauge for the budget health score (0–100). */
export function HealthGauge({ score, className }: { score: number; className?: string }) {
  const r = 52;
  const len = Math.PI * r;
  const tone = score >= 80 ? "text-success" : score >= 50 ? "text-warning" : "text-destructive";
  const word = score >= 80 ? "Healthy" : score >= 50 ? "Needs attention" : "Off track";
  return (
    <div className={cn("relative mx-auto w-full max-w-[220px]", className)} role="img" aria-label={`Budget health ${score} out of 100: ${word}`}>
      <svg viewBox="0 0 128 72" className="w-full">
        <path d={`M 12 64 A ${r} ${r} 0 0 1 116 64`} fill="none" stroke="hsl(var(--muted))" strokeWidth="10" strokeLinecap="round" />
        <path
          d={`M 12 64 A ${r} ${r} 0 0 1 116 64`}
          fill="none"
          stroke="currentColor"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={`${(len * score) / 100} ${len}`}
          className={cn(tone, "transition-[stroke-dasharray] duration-700")}
        />
      </svg>
      <div className="absolute inset-x-0 bottom-0 text-center">
        <p className="tabular text-3xl font-semibold leading-none">{score}</p>
        <p className={cn("mt-1 text-xs font-semibold", tone)}>{word}</p>
      </div>
    </div>
  );
}

/** Tiny month bars for a budget card: spending per month with the limit as a tick. */
export function MiniHistory({ items }: { items: { label: string; spent: number; limit: number; over: boolean; current?: boolean }[] }) {
  const { money } = useFormat();
  const max = Math.max(1, ...items.map((i) => Math.max(i.spent, i.limit)));
  if (!items.length) return null;
  return (
    <div className="flex h-12 items-end gap-1.5" aria-label="Spending in recent months">
      {items.map((i, k) => (
        <div key={k} className="group relative flex h-full min-w-0 flex-1 flex-col items-center justify-end" title={`${i.label}: ${money(i.spent)} of ${money(i.limit)}${i.over ? " (over)" : ""}`}>
          <div className="relative flex w-full flex-1 items-end">
            <div
              className={cn("w-full rounded-t-[3px] transition-[height] duration-500", i.over ? "bg-destructive/80" : i.current ? "bg-primary" : "bg-primary/35")}
              style={{ height: `${Math.max(3, (i.spent / max) * 100)}%` }}
            />
            {i.limit > 0 && <span className="absolute inset-x-[-2px] h-[2px] rounded-full bg-foreground/50" style={{ bottom: `${(i.limit / max) * 100}%` }} aria-hidden />}
          </div>
          <span className={cn("mt-1 text-[10px] leading-none text-muted-foreground", i.current && "font-semibold text-foreground")}>{i.label.slice(0, 3)}</span>
        </div>
      ))}
    </div>
  );
}
