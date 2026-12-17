import * as React from "react";
import { View, type LayoutChangeEvent } from "react-native";
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, Rect, Stop, Text as SvgText } from "react-native-svg";
import { Text } from "~/components/ui";
import { useFormat } from "~/hooks/use-settings";
import { useTheme } from "~/lib/theme";
import { cn } from "~/lib/utils";
import type { MonthResult, OverviewPoint, PacePoint } from "@/lib/budget";

/* The website's budget-charts.tsx (Recharts) drawn with react-native-svg: same series, colours and legends. */

const Y_W = 52; // y-axis label column
const PAD_T = 12;
const PAD_B = 22; // x labels

function useWidth() {
  const [w, setW] = React.useState(0);
  const onLayout = React.useCallback((e: LayoutChangeEvent) => setW(Math.round(e.nativeEvent.layout.width)), []);
  return { w, onLayout };
}

/** 4 round-number gridlines from 0 to at least `max`. */
function ticks(max: number) {
  const raw = Math.max(1, max) / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  return [0, 1, 2, 3, 4].map((i) => i * step);
}

export function LegendRow({ items, className }: { items: { label: string; color: string; dashed?: boolean }[]; className?: string }) {
  return (
    <View className={cn("mt-2 flex-row flex-wrap justify-center gap-x-4 gap-y-1", className)}>
      {items.map((i) => (
        <View key={i.label} className="flex-row items-center gap-1.5">
          <View className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: i.color }} />
          <Text className="text-[11px] text-muted-foreground">{i.label}</Text>
        </View>
      ))}
    </View>
  );
}

function ChartEmpty({ message, height }: { message: string; height: number }) {
  return (
    <View className="items-center justify-center rounded-lg border border-dashed border-border" style={{ height }}>
      <Text className="text-sm text-muted-foreground">{message}</Text>
    </View>
  );
}

function Axes({ w, h, max, money }: { w: number; h: number; max: number; money: (n: number, compact?: boolean) => string }) {
  const { colors } = useTheme();
  const t = ticks(max);
  const top = t[t.length - 1];
  const y = (v: number) => PAD_T + (1 - v / top) * (h - PAD_T - PAD_B);
  return (
    <G>
      {t.map((v) => (
        <G key={v}>
          <Line x1={Y_W} x2={w} y1={y(v)} y2={y(v)} stroke={colors.chartGrid} strokeWidth={1} />
          <SvgText x={Y_W - 6} y={y(v) + 3.5} fontSize={10} fill={colors.chartAxis} textAnchor="end">
            {money(v, true)}
          </SvgText>
        </G>
      ))}
    </G>
  );
}

/**
 * Detail sheet: spending so far this month, day by day, on a scale up to the
 * budget, with the latest total called out at the end of the line. Tap or drag
 * across the chart to read a day.
 */
export function MonthlyOverviewChart({ series, limit }: { series: PacePoint[]; limit: number }) {
  const { money, date } = useFormat();
  const { colors } = useTheme();
  const { w, onLayout } = useWidth();
  const [pick, setPick] = React.useState<number | null>(null);
  const H = 220;
  const TOP = 36;
  const RIGHT = 26;
  const YW = 46;
  const data = series.filter((p) => p.spent !== null);
  if (!data.length) return <ChartEmpty message="Nothing to show for this month yet" height={H} />;
  const top = Math.max(limit, ...data.map((p) => p.spent ?? 0)) || 1;
  const plotW = Math.max(1, w - YW - RIGHT);
  const x = (i: number) => YW + (data.length === 1 ? plotW / 2 : (i / (data.length - 1)) * plotW);
  const y = (v: number) => TOP + (1 - v / top) * (H - TOP - PAD_B);
  // Smooth line through the points (monotone-ish: horizontal control points).
  let line = "";
  data.forEach((p, i) => {
    const px = x(i);
    const py = y(p.spent ?? 0);
    if (!i) line = `M${px.toFixed(1)} ${py.toFixed(1)}`;
    else {
      const mx = (x(i - 1) + px) / 2;
      line += ` C${mx.toFixed(1)} ${y(data[i - 1].spent ?? 0).toFixed(1)} ${mx.toFixed(1)} ${py.toFixed(1)} ${px.toFixed(1)} ${py.toFixed(1)}`;
    }
  });
  const last = data.length - 1;
  const area = `${line} L${x(last).toFixed(1)} ${y(0)} L${x(0).toFixed(1)} ${y(0)} Z`;
  const xTicks = data.map((p, i) => ({ i, label: p.label })).filter((t) => t.i === 0 || t.i === last || +t.label % 5 === 0);
  const lastVal = data[last].spent ?? 0;
  const bubble = money(lastVal);
  const bw = bubble.length * 7.2 + 20;
  const sel = pick !== null ? data[pick] : null;
  const choose = (px: number) => setPick(Math.min(last, Math.max(0, Math.round(((px - YW) / plotW) * last))));

  return (
    <View>
      <View
        onLayout={onLayout}
        style={{ height: H }}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={(e) => choose(e.nativeEvent.locationX)}
        onResponderMove={(e) => choose(e.nativeEvent.locationX)}
        onResponderRelease={() => setTimeout(() => setPick(null), 1800)}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`Spent ${money(lastVal)} so far this month, of a ${money(limit)} budget`}
      >
        {w > 0 && (
          <Svg width={w} height={H}>
            <Defs>
              <LinearGradient id="budget-month" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={colors.primary} stopOpacity={0.22} />
                <Stop offset="1" stopColor={colors.primary} stopOpacity={0.02} />
              </LinearGradient>
            </Defs>
            {[0, top / 2, top].map((v) => (
              <G key={v}>
                <Line x1={YW} x2={w - RIGHT + 8} y1={y(v)} y2={y(v)} stroke={colors.chartGrid} strokeWidth={1} strokeDasharray="4 4" />
                <SvgText x={YW - 6} y={y(v) + 3.5} fontSize={10} fill={colors.chartAxis} textAnchor="end">
                  {money(v, true)}
                </SvgText>
              </G>
            ))}
            <Line x1={x(last)} x2={x(last)} y1={TOP - 6} y2={y(0)} stroke={colors.chartGrid} strokeWidth={1.5} />
            <Path d={area} fill="url(#budget-month)" />
            <Path d={line} stroke={colors.primary} strokeWidth={2.5} fill="none" />
            {xTicks.map((t) => (
              <SvgText key={t.i} x={x(t.i)} y={H - 6} fontSize={10} fill={colors.chartAxis} textAnchor="middle">
                {t.label}
              </SvgText>
            ))}
            {/* Latest total */}
            <Rect x={x(last) - bw + 22} y={y(lastVal) - 40} width={bw} height={26} rx={13} fill={alphaHex(colors.primary, 0.12)} />
            <SvgText x={x(last) - bw / 2 + 22} y={y(lastVal) - 22.5} fontSize={12.5} fontWeight="700" fill={colors.foreground} textAnchor="middle">
              {bubble}
            </SvgText>
            <Circle cx={x(last)} cy={y(lastVal)} r={5.5} fill={colors.primary} stroke={colors.card} strokeWidth={2} />
            {pick !== null && pick !== last ? <Circle cx={x(pick)} cy={y(data[pick].spent ?? 0)} r={4} fill={colors.primary} stroke={colors.card} strokeWidth={2} /> : null}
          </Svg>
        )}
      </View>
      {sel ? (
        <Text className="mt-1 text-center text-xs text-muted-foreground">
          {date(sel.day)}: <Text className="text-xs font-semibold text-foreground">{money(sel.spent ?? 0)}</Text> spent so far
        </Text>
      ) : null}
    </View>
  );
}

const alphaHex = (hex: string, a: number) => `${hex}${Math.round(a * 255).toString(16).padStart(2, "0")}`;

/** This month, day by day: spending so far against the even pace and the budget, with the projection to the month end. */
export function PaceChart({ series, limit, projected }: { series: PacePoint[]; limit: number; projected: number }) {
  const { money } = useFormat();
  const { colors } = useTheme();
  const { w, onLayout } = useWidth();
  const H = 220;
  if (!series.length) return <ChartEmpty message="Nothing to show for this month yet" height={H} />;
  const overPace = projected > limit;
  const hasProjection = series.some((p) => p.projected !== null);
  const dataMax = Math.max(limit, ...series.map((p) => Math.max(p.spent ?? 0, p.pace, p.projected ?? 0))) * 1.08;
  const top = ticks(dataMax)[4];
  const plotW = Math.max(1, w - Y_W - 6);
  const x = (i: number) => Y_W + (series.length === 1 ? plotW / 2 : (i / (series.length - 1)) * plotW);
  const y = (v: number) => PAD_T + (1 - v / top) * (H - PAD_T - PAD_B);
  const path = (key: "spent" | "pace" | "projected") => {
    let d = "";
    let pen = false;
    series.forEach((p, i) => {
      const v = p[key];
      if (v === null || v === undefined) {
        pen = false;
        return;
      }
      d += `${pen ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)} `;
      pen = true;
    });
    return d;
  };
  const spentIdx = series.map((p, i) => (p.spent !== null ? i : -1)).filter((i) => i >= 0);
  const area =
    spentIdx.length > 1
      ? `${path("spent")}L${x(spentIdx[spentIdx.length - 1]).toFixed(1)} ${y(0)} L${x(spentIdx[0]).toFixed(1)} ${y(0)} Z`
      : "";
  const labelEvery = Math.max(1, Math.ceil(series.length / 6));
  const warn = colors.warning;
  const neutral = colors.chartAxis;
  return (
    <View>
      <View onLayout={onLayout} style={{ height: H }}>
        {w > 0 && (
          <Svg width={w} height={H}>
            <Defs>
              <LinearGradient id="budget-spent" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={colors.primary} stopOpacity={0.28} />
                <Stop offset="1" stopColor={colors.primary} stopOpacity={0.02} />
              </LinearGradient>
            </Defs>
            <Axes w={w} h={H} max={dataMax} money={money} />
            <Line x1={Y_W} x2={w} y1={y(limit)} y2={y(limit)} stroke={colors.destructive} strokeDasharray="4 4" strokeWidth={1.5} />
            <SvgText x={Y_W + 4} y={y(limit) - 4} fontSize={11} fill={colors.mutedForeground}>
              Budget
            </SvgText>
            <Path d={path("pace")} stroke={neutral} strokeWidth={1.5} strokeDasharray="5 4" fill="none" />
            {hasProjection && <Path d={path("projected")} stroke={overPace ? warn : neutral} strokeWidth={2} strokeDasharray="2 4" fill="none" />}
            {area ? <Path d={area} fill="url(#budget-spent)" /> : null}
            <Path d={path("spent")} stroke={colors.primary} strokeWidth={2} fill="none" strokeLinejoin="round" />
            {series.map((p, i) =>
              i % labelEvery === 0 || i === series.length - 1 ? (
                <SvgText key={p.day} x={x(i)} y={H - 6} fontSize={10} fill={colors.chartAxis} textAnchor="middle">
                  {p.label}
                </SvgText>
              ) : null,
            )}
          </Svg>
        )}
      </View>
      <LegendRow
        items={[
          { label: "Spent so far", color: colors.primary },
          { label: "Even pace", color: neutral },
          ...(hasProjection ? [{ label: "Projected", color: overPace ? warn : neutral }] : []),
          { label: "Budget", color: colors.destructive },
        ]}
      />
    </View>
  );
}

type BarRow = { label: string; a: number; b?: number; line?: number; aColor: string; aOpacity?: number; bColor?: string; bOpacity?: number };

/** Grouped bars per month with an optional dashed limit step. */
function Bars({ rows, height }: { rows: BarRow[]; height: number }) {
  const { money } = useFormat();
  const { colors } = useTheme();
  const { w, onLayout } = useWidth();
  const max = Math.max(1, ...rows.map((r) => Math.max(r.a, r.b ?? 0, r.line ?? 0)));
  const top = ticks(max)[4];
  const plotW = Math.max(1, w - Y_W - 6);
  const slot = plotW / Math.max(1, rows.length);
  const grouped = rows.some((r) => r.b !== undefined);
  const barW = Math.min(26, (slot * 0.7) / (grouped ? 2 : 1));
  const y = (v: number) => PAD_T + (1 - v / top) * (height - PAD_T - PAD_B);
  const base = y(0);
  const bar = (cx: number, v: number, color: string, opacity = 1, k = "") => {
    const yy = y(v);
    const hh = Math.max(0, base - yy);
    const r = Math.min(4, hh / 2, barW / 2);
    // Rounded top corners only (radius [4, 4, 0, 0] on the website).
    const d = `M${cx - barW / 2} ${base} L${cx - barW / 2} ${yy + r} Q${cx - barW / 2} ${yy} ${cx - barW / 2 + r} ${yy} L${cx + barW / 2 - r} ${yy} Q${cx + barW / 2} ${yy} ${cx + barW / 2} ${yy + r} L${cx + barW / 2} ${base} Z`;
    return <Path key={k} d={d} fill={color} fillOpacity={opacity} />;
  };
  let step = "";
  rows.forEach((r, i) => {
    if (r.line === undefined) return;
    const x0 = Y_W + i * slot;
    step += `${i === 0 ? "M" : "L"}${x0.toFixed(1)} ${y(r.line).toFixed(1)} L${(x0 + slot).toFixed(1)} ${y(r.line).toFixed(1)} `;
  });
  return (
    <View onLayout={onLayout} style={{ height }}>
      {w > 0 && (
        <Svg width={w} height={height}>
          <Axes w={w} h={height} max={max} money={money} />
          {rows.map((r, i) => {
            const cx = Y_W + i * slot + slot / 2;
            return (
              <G key={`${r.label}-${i}`}>
                {grouped ? (
                  <>
                    {bar(cx - barW / 2 - 1, r.a, r.aColor, r.aOpacity, "a")}
                    {bar(cx + barW / 2 + 1, r.b ?? 0, r.bColor ?? r.aColor, r.bOpacity, "b")}
                  </>
                ) : (
                  bar(cx, r.a, r.aColor, r.aOpacity, "a")
                )}
                <SvgText x={cx} y={height - 6} fontSize={10} fill={colors.chartAxis} textAnchor="middle">
                  {r.label}
                </SvgText>
              </G>
            );
          })}
          {step ? <Path d={step} stroke={colors.chartAxis} strokeWidth={2} strokeDasharray="5 4" fill="none" /> : null}
          <Rect x={Y_W} y={base} width={plotW} height={1} fill={colors.chartGrid} />
        </Svg>
      )}
    </View>
  );
}

/** Earlier months against the budget: bars are spending (over-budget months red), the dashed line is the limit. */
export function HistoryChart({ history, current }: { history: MonthResult[]; current?: { label: string; spent: number; limit: number; over: boolean } }) {
  const { colors } = useTheme();
  const data = [
    ...history.map((h) => ({ label: h.label, spent: h.spent, limit: h.limit, over: h.over, before: h.beforeStart })),
    ...(current ? [{ label: current.label, spent: current.spent, limit: current.limit, over: current.over, before: false }] : []),
  ];
  if (!data.length || data.every((d) => d.spent === 0)) return <ChartEmpty message="No earlier months to compare yet" height={200} />;
  const anyOver = data.some((d) => d.over);
  return (
    <View>
      <Bars height={200} rows={data.map((d) => ({ label: d.label, a: d.spent, line: d.limit, aColor: d.over ? colors.destructive : colors.primary, aOpacity: d.before ? 0.45 : 1 }))} />
      <LegendRow
        items={[{ label: "Spent", color: colors.primary }, ...(anyOver ? [{ label: "Overspent", color: colors.destructive }] : []), { label: "Budget", color: colors.chartAxis }]}
      />
    </View>
  );
}

const OTHER = "#94a3b8";

/** All category budgets together: budgeted vs spent per month. */
export function OverviewChart({ data }: { data: OverviewPoint[] }) {
  const { colors } = useTheme();
  if (!data.length || data.every((d) => d.budgeted === 0 && d.spent === 0)) return <ChartEmpty message="Budgets will show here month by month" height={200} />;
  const anyOver = data.some((d) => d.budgeted && d.spent > d.budgeted);
  return (
    <View className="gap-1">
      <Bars
        height={240}
        rows={data.map((d) => ({
          label: d.label,
          a: d.budgeted,
          aColor: OTHER,
          aOpacity: d.estimated ? 0.25 : 0.6,
          b: d.spent,
          bColor: d.budgeted && d.spent > d.budgeted ? colors.destructive : colors.primary,
          bOpacity: d.estimated ? 0.55 : 1,
        }))}
      />
      <LegendRow items={[{ label: "Budgeted", color: OTHER }, { label: "Spent", color: colors.primary }, ...(anyOver ? [{ label: "Overspent", color: colors.destructive }] : [])]} />
      {data.some((d) => d.estimated) ? <Text className="text-[11px] text-muted-foreground">Faded months are before your budgets started, compared with today's amounts.</Text> : null}
    </View>
  );
}
