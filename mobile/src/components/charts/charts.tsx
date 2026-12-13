import * as React from "react";
import { Pressable, View } from "react-native";
import { BarChart, LineChart, PieChart } from "react-native-gifted-charts";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Defs, LinearGradient as SvgGradient, Path, Stop } from "react-native-svg";
import { MoreHorizontal, type LucideIcon } from "lucide-react-native";
import { Segmented, Text } from "~/components/ui";
import { useFormat } from "~/hooks/use-settings";
import { alpha } from "~/lib/theme";
import { cn } from "~/lib/utils";
import { getCategoryIcon } from "@/lib/constants";
import { autoInterval, calculatedHistory, effectiveBounds, type Interval } from "@/lib/analytics";
import { daysInRange } from "@/lib/dates";
import type { Category, DateRange, ExpensePoint } from "@/lib/types";
import {
  ChartEmpty,
  ChartReadout,
  LegendRow,
  OTHER_COLOR,
  PLOT_HEIGHT,
  PointerCard,
  XLabels,
  Y_AXIS_WIDTH,
  niceMax,
  truncate,
  useChartColors,
  useWidth,
} from "./chart-kit";

/* The website's src/components/charts/charts.tsx, drawn with react-native-gifted-charts. */

export interface CategorySlice {
  id: string;
  name: string;
  color: string;
  total: number;
  /** Category icon name (for the icon bars) */
  icon?: string;
}

/** Any time series the charts draw: label + total (+ running total). */
export interface ChartPoint {
  key?: string;
  label: string;
  total: number;
  cumulative?: number;
}

/** gifted-charts wants #rrggbb for alpha math; category colours already are. */
const fade = (hex: string, a: number) => (/^#[0-9a-f]{6}$/i.test(hex) ? alpha(hex, a) : hex);

/** Axis maths shared by the bar and line charts, including values below zero. */
function scale(values: number[]) {
  const max = Math.max(0, ...values);
  const min = Math.min(0, ...values);
  const top = niceMax(Math.max(max, -min) || 1);
  const step = top / 4;
  const sections = Math.max(1, Math.ceil(max / step)) || 4;
  const below = min < 0 ? Math.ceil(-min / step) : 0;
  return { maxValue: step * sections, sections, stepValue: step, below, mostNegativeValue: below ? -below * step : undefined };
}

function useAxisProps() {
  const c = useChartColors();
  const { money } = useFormat();
  return {
    yAxisLabelWidth: Y_AXIS_WIDTH,
    yAxisThickness: 0,
    xAxisThickness: 1,
    xAxisColor: c.grid,
    rulesColor: c.grid,
    rulesType: "solid" as const,
    yAxisTextStyle: { color: c.axis, fontSize: 10 },
    formatYLabel: (v: string) => money(Number(v), true),
    disableScroll: true,
    xAxisLabelsHeight: 0,
    labelsExtraHeight: 0,
  };
}

/* Donut ---------------------------------------------------------------- */

/** Folds categories beyond `max` into a single "Other" slice. */
export function foldSlices(slices: CategorySlice[], max = 8): CategorySlice[] {
  const sorted = slices.filter((s) => s.total > 0).sort((a, b) => b.total - a.total);
  if (sorted.length <= max) return sorted;
  const head = sorted.slice(0, max - 1);
  const rest = sorted.slice(max - 1);
  return [...head, { id: "__other", name: `Other (${rest.length})`, color: OTHER_COLOR, total: rest.reduce((s, r) => s + r.total, 0) }];
}

export function CategoryDonut({ slices, total }: { slices: CategorySlice[]; total: number }) {
  const { money } = useFormat();
  const c = useChartColors();
  const data = React.useMemo(() => foldSlices(slices), [slices]);
  const [sel, setSel] = React.useState<number | null>(null);
  React.useEffect(() => setSel(null), [data]);
  if (!data.length) return <ChartEmpty />;
  const picked = sel !== null ? data[sel] : null;
  const pct = (v: number) => (total > 0 ? ((v / total) * 100).toFixed(1) : "0.0");

  return (
    <View className="gap-4">
      <View className="items-center">
        <PieChart
          donut
          radius={104}
          innerRadius={67}
          innerCircleColor={c.surface}
          strokeColor={c.surface}
          strokeWidth={data.length > 1 ? 2 : 0}
          focusOnPress
          toggleFocusOnPress
          extraRadius={6}
          focusedPieIndex={sel ?? -1}
          isAnimated
          animationDuration={600}
          data={data.map((d, i) => ({ value: d.total, color: d.color, focused: sel === i, onPress: () => setSel((s) => (s === i ? null : i)) }))}
          centerLabelComponent={() => (
            <View className="max-w-[120px] items-center">
              <Text numberOfLines={1} className="text-xs text-muted-foreground">
                {picked ? picked.name : "Total"}
              </Text>
              <Text numberOfLines={1} adjustsFontSizeToFit className="text-lg font-semibold tabular-nums">
                {money(picked ? picked.total : total, (picked ? picked.total : total) >= 1e7)}
              </Text>
              {picked ? <Text className="text-[11px] text-muted-foreground tabular-nums">{pct(picked.total)}%</Text> : null}
            </View>
          )}
        />
      </View>
      <View className="gap-0.5">
        {data.map((d, i) => (
          <Pressable
            key={d.id}
            onPress={() => setSel((s) => (s === i ? null : i))}
            className={cn("flex-row items-center gap-2.5 rounded-lg px-1.5 py-1.5", sel === i && "bg-muted/60")}
            accessibilityLabel={`${d.name}: ${money(d.total)}, ${pct(d.total)}%`}
          >
            <View className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: d.color }} />
            <Text numberOfLines={1} className="min-w-0 flex-1 text-sm">
              {d.name}
            </Text>
            <Text className="text-xs text-muted-foreground tabular-nums">{pct(d.total)}%</Text>
            <Text numberOfLines={1} className="w-[5.5rem] text-right text-sm font-medium tabular-nums">
              {money(d.total, d.total >= 1e6)}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/* Vertical bars (one series) ------------------------------------------ */

function ValueBars({
  labels,
  values,
  colors,
  name,
  readoutLabel,
  footnote,
}: {
  labels: string[];
  values: number[];
  colors: string[];
  name: string;
  /** Text for the tapped bar (default: its label) */
  readoutLabel?: (i: number) => string;
  footnote?: (i: number) => string | null;
}) {
  const { money } = useFormat();
  const axis = useAxisProps();
  const { width, onLayout } = useWidth();
  const [sel, setSel] = React.useState<number | null>(null);
  React.useEffect(() => setSel(null), [values]);

  const n = values.length;
  const plotW = Math.max(0, width - Y_AXIS_WIDTH - 4);
  const per = n ? plotW / n : 0;
  const barWidth = Math.max(2, Math.min(36, per * 0.62));
  const spacing = Math.max(0, per - barWidth);
  const s = scale(values);
  const centers = values.map((_, i) => Y_AXIS_WIDTH + spacing / 2 + i * per + barWidth / 2);

  return (
    <View onLayout={onLayout} className="min-h-[240px] w-full">
      <ChartReadout
        label={sel !== null ? (readoutLabel?.(sel) ?? `${labels[sel]} · ${name}`) : null}
        value={sel !== null ? money(values[sel]) : null}
        color={sel !== null ? colors[sel] : undefined}
        extra={sel !== null ? footnote?.(sel) : null}
      />
      {width > 0 && (
        <>
          <BarChart
            {...axis}
            data={values.map((v, i) => ({
              value: v,
              frontColor: sel === null || sel === i ? colors[i] : fade(colors[i], 0.45),
              onPress: () => setSel((x) => (x === i ? null : i)),
            }))}
            width={plotW}
            height={PLOT_HEIGHT}
            barWidth={barWidth}
            spacing={spacing}
            initialSpacing={spacing / 2}
            endSpacing={0}
            noOfSections={s.sections}
            maxValue={s.maxValue}
            stepValue={s.stepValue}
            noOfSectionsBelowXAxis={s.below}
            mostNegativeValue={s.mostNegativeValue}
            barBorderTopLeftRadius={4}
            barBorderTopRightRadius={4}
            isAnimated
            animationDuration={500}
          />
          <XLabels labels={labels} centers={centers} width={width} />
        </>
      )}
    </View>
  );
}

/* Period bars (monthly / yearly) ------------------------------------- */

export function PeriodBarChart({ data, color, name = "Expenses" }: { data: ChartPoint[]; color?: string; name?: string }) {
  const c = useChartColors();
  if (!data.length || data.every((d) => d.total === 0)) return <ChartEmpty />;
  const fill = color ?? c.primary;
  return <ValueBars labels={data.map((d) => d.label)} values={data.map((d) => d.total)} colors={data.map(() => fill)} name={name} />;
}

/* Trend line / cumulative area -------------------------------------- */

function SeriesLine({ labels, values, color, name, area }: { labels: string[]; values: number[]; color: string; name: string; area: boolean }) {
  const { money } = useFormat();
  const c = useChartColors();
  const axis = useAxisProps();
  const { width, onLayout } = useWidth();
  const n = values.length;
  const plotW = Math.max(0, width - Y_AXIS_WIDTH - 4);
  const pad = 10;
  const spacing = n > 1 ? (plotW - pad * 2) / (n - 1) : 0;
  const s = scale(values);
  const centers = values.map((_, i) => Y_AXIS_WIDTH + pad + i * spacing);

  return (
    <View onLayout={onLayout} className="min-h-[240px] w-full">
      <ChartReadout placeholder="Touch and drag across the chart for details" />
      {width > 0 && (
        <>
          <LineChart
            {...axis}
            data={values.map((v) => ({ value: v }))}
            areaChart={area}
            curved
            color={color}
            thickness={2}
            startFillColor={color}
            endFillColor={color}
            startOpacity={area ? 0.28 : 0}
            endOpacity={area ? 0.02 : 0}
            hideDataPoints={area || n > 31}
            dataPointsColor={color}
            dataPointsRadius={3}
            width={plotW}
            height={PLOT_HEIGHT}
            spacing={spacing}
            initialSpacing={pad}
            endSpacing={pad}
            noOfSections={s.sections}
            maxValue={s.maxValue}
            stepValue={s.stepValue}
            noOfSectionsBelowXAxis={s.below}
            mostNegativeValue={s.mostNegativeValue}
            isAnimated
            animationDuration={600}
            pointerConfig={{
              pointerStripColor: c.axis,
              pointerStripWidth: 1,
              strokeDashArray: [3, 3],
              pointerColor: color,
              radius: 5,
              pointerLabelWidth: 150,
              pointerLabelHeight: 64,
              autoAdjustPointerLabelPosition: true,
              activatePointersOnLongPress: false,
              pointerVanishDelay: 1500,
              pointerLabelComponent: (items: { value?: number }[], _s: unknown, index: number) => (
                <PointerCard label={labels[index]} rows={[{ name, value: money(items?.[0]?.value ?? values[index] ?? 0), color }]} />
              ),
            }}
          />
          <XLabels labels={labels} centers={centers} width={width} />
        </>
      )}
    </View>
  );
}

export function TrendLineChart({ data, color }: { data: ChartPoint[]; color?: string }) {
  const c = useChartColors();
  if (!data.length || data.every((d) => d.total === 0)) return <ChartEmpty />;
  return <SeriesLine labels={data.map((d) => d.label)} values={data.map((d) => d.total)} color={color ?? c.primary} name="Spending" area={false} />;
}

export function CumulativeAreaChart({
  data,
  dataKey = "cumulative",
  name = "Cumulative",
  color,
}: {
  data: ChartPoint[];
  dataKey?: "cumulative" | "total";
  name?: string;
  color?: string;
}) {
  const c = useChartColors();
  if (!data.length || data.every((d) => d.total === 0)) return <ChartEmpty />;
  return <SeriesLine labels={data.map((d) => d.label)} values={data.map((d) => (dataKey === "total" ? d.total : (d.cumulative ?? 0)))} color={color ?? c.emerald} name={name} area />;
}

/* Top categories (horizontal) ---------------------------------------- */

export function TopCategoriesChart({ slices, total, limit = 8 }: { slices: CategorySlice[]; total: number; limit?: number }) {
  const { money } = useFormat();
  const [sel, setSel] = React.useState<string | null>(null);
  const data = React.useMemo(
    () =>
      slices
        .filter((s) => s.total > 0)
        .sort((a, b) => b.total - a.total)
        .slice(0, limit),
    [slices, limit],
  );
  if (!data.length) return <ChartEmpty />;
  const max = data[0].total || 1;
  const picked = data.find((d) => d.id === sel);
  return (
    <View>
      <ChartReadout
        label={picked?.name}
        value={picked ? money(picked.total) : null}
        color={picked?.color}
        extra={picked && total > 0 ? `${((picked.total / total) * 100).toFixed(1)}%` : null}
      />
      <View className="gap-2.5">
        {data.map((d) => (
          <Pressable key={d.id} onPress={() => setSel((x) => (x === d.id ? null : d.id))} className="flex-row items-center gap-2" accessibilityLabel={`${d.name}: ${money(d.total)}`}>
            <Text numberOfLines={1} className="w-24 text-[11px] text-muted-foreground">
              {truncate(d.name, 13)}
            </Text>
            <View className="h-[18px] flex-1 justify-center">
              <View
                className="h-[18px] rounded-r"
                style={{ width: `${Math.max(2, (d.total / max) * 100)}%`, backgroundColor: sel === null || sel === d.id ? d.color : fade(d.color, 0.45) }}
              />
            </View>
            <Text numberOfLines={1} className="w-[4.5rem] text-right text-[11px] font-medium tabular-nums">
              {money(d.total, true)}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/* Compare (grouped bars, single axis) -------------------------------- */

export function CompareBarChart({ rows, labelA, labelB }: { rows: { name: string; a: number; b: number }[]; labelA: string; labelB: string }) {
  const { money } = useFormat();
  const c = useChartColors();
  const axis = useAxisProps();
  const { width, onLayout } = useWidth();
  const [sel, setSel] = React.useState<number | null>(null);
  React.useEffect(() => setSel(null), [rows]);
  if (!rows.length || rows.every((r) => r.a === 0 && r.b === 0)) return <ChartEmpty message="No expenses in either period" />;

  const n = rows.length;
  const plotW = Math.max(0, width - Y_AXIS_WIDTH - 4);
  const per = plotW / n;
  const gap = 2;
  const barW = Math.max(2, Math.min(22, (per * 0.72 - gap) / 2));
  const after = Math.max(0, per - barW * 2 - gap);
  const s = scale(rows.flatMap((r) => [r.a, r.b]));
  const centers = rows.map((_, i) => Y_AXIS_WIDTH + after / 2 + i * per + barW + gap / 2);
  const on = (i: number) => sel === null || sel === i;

  return (
    <View className="gap-3">
      <LegendRow
        items={[
          { label: labelA, color: c.primary },
          { label: labelB, color: c.emerald },
        ]}
      />
      <View onLayout={onLayout} className="min-h-[280px] w-full">
        <ChartReadout
          label={sel !== null ? rows[sel].name : null}
          value={sel !== null ? `${labelA} ${money(rows[sel].a)}` : null}
          extra={sel !== null ? `${labelB} ${money(rows[sel].b)}` : null}
        />
        {width > 0 && (
          <>
            <BarChart
              {...axis}
              data={rows.flatMap((r, i) => [
                { value: r.a, frontColor: on(i) ? c.primary : fade(c.primary, 0.45), spacing: gap, onPress: () => setSel((x) => (x === i ? null : i)) },
                { value: r.b, frontColor: on(i) ? c.emerald : fade(c.emerald, 0.45), spacing: after, onPress: () => setSel((x) => (x === i ? null : i)) },
              ])}
              width={plotW}
              height={230}
              barWidth={barW}
              initialSpacing={after / 2}
              endSpacing={0}
              noOfSections={s.sections}
              maxValue={s.maxValue}
              stepValue={s.stepValue}
              noOfSectionsBelowXAxis={s.below}
              mostNegativeValue={s.mostNegativeValue}
              barBorderTopLeftRadius={4}
              barBorderTopRightRadius={4}
              isAnimated
              animationDuration={500}
            />
            <XLabels labels={rows.map((r) => truncate(r.name, 10))} centers={centers} width={width} labelWidth={64} />
          </>
        )}
      </View>
    </View>
  );
}

/* Calculated category history ---------------------------------------- */

export function CalculatedHistoryChart({ categories, category, points, range }: { categories: Category[]; category: Category; points: ExpensePoint[]; range: DateRange }) {
  const { weekStartsOn } = useFormat();
  const bounds = effectiveBounds(range, points);
  const auto: Interval = bounds ? autoInterval(daysInRange(bounds.from, bounds.to)) : "month";
  const [picked, setPicked] = React.useState<Interval | null>(null);
  const interval = ((picked ?? auto) === "year" ? "month" : (picked ?? auto)) as Exclude<Interval, "year">;
  const [mode, setMode] = React.useState<"period" | "cumulative">("period");

  const data = React.useMemo(() => calculatedHistory(categories, category.id, points, range, interval, weekStartsOn), [categories, category.id, points, range, interval, weekStartsOn]);
  const chartData = data.map((d) => ({ label: d.label, value: mode === "period" ? d.value : d.cumulative, error: d.error }));
  const errors = data.filter((d) => d.error && d.value === null).length;
  const hasData = chartData.some((d) => (d.value ?? 0) !== 0);

  return (
    <View className="gap-4">
      <View className="gap-2">
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: "period", label: "Per period" },
            { value: "cumulative", label: "Cumulative" },
          ]}
        />
        <Segmented
          size="sm"
          value={interval}
          onChange={(v) => setPicked(v)}
          options={[
            { value: "day", label: "Daily" },
            { value: "week", label: "Weekly" },
            { value: "month", label: "Monthly" },
          ]}
        />
      </View>
      {!hasData ? (
        <ChartEmpty message="No values for this formula in the selected period" />
      ) : (
        <ValueBars
          labels={chartData.map((d) => d.label)}
          values={chartData.map((d) => d.value ?? 0)}
          colors={chartData.map(() => category.color)}
          name={category.name}
          footnote={(i) => chartData[i].error ?? null}
        />
      )}
      {errors > 0 && (
        <Text className="text-xs text-muted-foreground">
          {errors} period{errors > 1 ? "s" : ""} could not be calculated (for example, division by zero) and {errors > 1 ? "are" : "is"} shown empty.
        </Text>
      )}
    </View>
  );
}

/* Top categories as bars with icons (top 4 + Others) -------------------- */

/**
 * Vertical bars for the 4 biggest categories plus "Others" for the rest, each in
 * its category colour with its icon and name underneath and the share of spending
 * on top. The biggest bar is highlighted.
 */
export function CategoryShareBars({ slices, total, top = 4 }: { slices: CategorySlice[]; total: number; top?: number }) {
  const { money } = useFormat();
  const bars = React.useMemo(() => {
    const sorted = [...slices].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
    const head = sorted.slice(0, top);
    const rest = sorted.slice(top);
    const sum = sorted.reduce((s, r) => s + r.total, 0) || total || 1;
    const rows = head.map((s) => ({ ...s, others: 0 }));
    if (rest.length) rows.push({ id: "__others", name: "Others", color: OTHER_COLOR, icon: "__others", total: rest.reduce((s, r) => s + r.total, 0), others: rest.length });
    // Whole percentages that add up to 100 (largest remainder).
    const raw = rows.map((r) => (r.total / sum) * 100);
    const pct = raw.map(Math.floor);
    let left = 100 - pct.reduce((a, b) => a + b, 0);
    raw
      .map((v, i) => ({ i, frac: v - Math.floor(v) }))
      .sort((a, b) => b.frac - a.frac)
      .forEach(({ i }) => {
        if (left > 0) {
          pct[i]++;
          left--;
        }
      });
    const max = Math.max(...rows.map((r) => r.total), 1);
    return rows.map((r, i) => ({ ...r, pct: pct[i], height: r.total > 0 ? Math.max(6, (r.total / max) * 100) : 2 }));
  }, [slices, total, top]);

  if (!bars.length) return <ChartEmpty />;
  return (
    <View className="flex-row items-end gap-3" accessibilityRole="list" accessibilityLabel="Top categories by share of spending">
      {bars.map((b, i) => {
        const I = (b.icon === "__others" ? MoreHorizontal : getCategoryIcon(b.icon ?? "")) as unknown as LucideIcon;
        const lead = i === 0;
        return (
          <View key={b.id} className="min-w-0 flex-1 items-center" accessibilityLabel={`${b.name}${b.others ? ` (${b.others} categories)` : ""}: ${money(b.total)} · ${b.pct}%`}>
            <View className="h-[150px] w-full items-center justify-end">
              <Text className={cn("mb-1.5 text-xs font-semibold tabular-nums", lead ? "text-foreground" : "text-muted-foreground")}>{b.pct}%</Text>
              <LinearGradient
                colors={[b.color, fade(b.color, 0.8)]}
                style={{
                  height: `${b.height * 0.85}%`,
                  width: "70%",
                  maxWidth: 70,
                  borderTopLeftRadius: 3,
                  borderTopRightRadius: 3,
                  shadowColor: b.color,
                  shadowOpacity: lead ? 0.5 : 0,
                  shadowRadius: 11,
                  shadowOffset: { width: 0, height: -6 },
                  elevation: lead ? 4 : 0,
                }}
              />
            </View>
            {/* Soft reflection under the bar: the bar's colour fading to nothing */}
            <LinearGradient
              pointerEvents="none"
              colors={[fade(b.color, b.total > 0 ? 0.35 : 0.2), fade(b.color, 0.12), fade(b.color, 0.03), "transparent"]}
              locations={[0, 0.4, 0.75, 1]}
              style={{ height: 24, width: "70%", maxWidth: 70 }}
            />
            <View className="-mt-2.5 h-8 w-8 items-center justify-center">
              <I color={b.color} size={20} strokeWidth={2} />
            </View>
            <Text numberOfLines={1} className="mt-1 w-full text-center text-[11px] text-muted-foreground">
              {b.name}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

/* Sparkline (the dashboard's balance card) ----------------------------- */

let sparkId = 0;

/** Small smooth line of the daily balance with a soft fill under it. */
export function Sparkline({ values, color = "#ffffff", muted = false, width = 112, height = 48 }: { values: number[]; color?: string; muted?: boolean; width?: number; height?: number }) {
  const id = React.useMemo(() => `spark-${++sparkId}`, []);
  if (values.length < 2) return <View style={{ width, height }} />;
  const w = 200;
  const h = 80;
  const pad = 4;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [pad + (i / (values.length - 1)) * (w - pad * 2), pad + (1 - (v - min) / span) * (h - pad * 2)]);
  // Smooth curve through the points (Catmull-Rom as cubic Béziers).
  const f = (n: number) => n.toFixed(1);
  let line = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i - 1] ?? pts[i];
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[i + 1];
    const [x3, y3] = pts[i + 2] ?? pts[i + 1];
    const t = 6;
    line += ` C${f(x1 + (x2 - x0) / t)} ${f(y1 + (y2 - y0) / t)} ${f(x2 - (x3 - x1) / t)} ${f(y2 - (y3 - y1) / t)} ${f(x2)} ${f(y2)}`;
  }
  const area = `${line} L${pts[pts.length - 1][0].toFixed(1)} ${h} L${pts[0][0].toFixed(1)} ${h} Z`;
  return (
    <Svg width={width} height={height} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Defs>
        <SvgGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0%" stopColor={color} stopOpacity={muted ? 0.12 : 0.22} />
          <Stop offset="100%" stopColor={color} stopOpacity={0} />
        </SvgGradient>
      </Defs>
      <Path d={area} fill={`url(#${id})`} />
      <Path d={line} fill="none" stroke={color} strokeOpacity={muted ? 0.5 : 0.75} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </Svg>
  );
}
