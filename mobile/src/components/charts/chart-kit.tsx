import * as React from "react";
import { View, type LayoutChangeEvent } from "react-native";
import { BarChart3 } from "lucide-react-native";
import { Icon, Text } from "~/components/ui";
import { useTheme } from "~/lib/theme";
import { cn } from "~/lib/utils";
import { usePeriodWords } from "~/lib/period";

/* The website's chart-kit (src/components/charts/chart-kit.tsx): shared tokens and boxes. */

export const OTHER_COLOR = "#94a3b8";
/** Chart plot height (the website's h-[240px] phone box minus the axis labels). */
export const PLOT_HEIGHT = 190;
export const Y_AXIS_WIDTH = 52;

export function truncate(s: string, n: number) {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

/** Theme colours for charts (the website's --chart-* CSS variables). */
export function useChartColors() {
  const { colors } = useTheme();
  return {
    primary: colors.primary,
    emerald: colors.success,
    grid: colors.chartGrid,
    axis: colors.chartAxis,
    surface: colors.card,
    foreground: colors.foreground,
    muted: colors.mutedForeground,
  };
}

/** A round axis maximum (1, 2, 2.5, 5 × 10ⁿ) split into `sections` equal steps. */
export function niceMax(max: number, sections = 4) {
  if (!(max > 0)) return sections;
  const raw = max / sections;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? 10 * pow;
  return step * sections;
}

/** Width of a view, measured on layout (charts draw in pixels). */
export function useWidth(initial = 0) {
  const [width, setWidth] = React.useState(initial);
  const onLayout = React.useCallback((e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width);
    setWidth((old) => (Math.abs(old - w) > 1 ? w : old));
  }, []);
  return { width, onLayout };
}

/** Indexes of the x labels to show so they never overlap (first and last always). */
export function labelIndexes(count: number, plotWidth: number, labelWidth = 56): Set<number> {
  const fit = Math.max(2, Math.floor(plotWidth / labelWidth));
  if (count <= fit) return new Set(Array.from({ length: count }, (_, i) => i));
  const step = Math.ceil((count - 1) / (fit - 1));
  const out = new Set<number>();
  for (let i = 0; i < count; i += step) out.add(i);
  // Keep the last one, dropping its neighbour when they'd touch.
  const last = count - 1;
  if (!out.has(last)) {
    const prev = Math.floor(last / step) * step;
    if (last - prev < step * 0.6) out.delete(prev);
    out.add(last);
  }
  return out;
}

/** X-axis labels drawn by us (centred under each point / bar, thinned to fit). */
export function XLabels({ labels, centers, width, labelWidth = 56 }: { labels: string[]; centers: number[]; width: number; labelWidth?: number }) {
  const c = useChartColors();
  const show = labelIndexes(labels.length, width - Y_AXIS_WIDTH, labelWidth);
  return (
    <View style={{ height: 18, width }} pointerEvents="none">
      {labels.map((l, i) =>
        show.has(i) ? (
          <Text
            key={i}
            numberOfLines={1}
            style={{
              position: "absolute",
              width: labelWidth,
              left: Math.min(Math.max(centers[i] - labelWidth / 2, Y_AXIS_WIDTH - 8), width - labelWidth),
              textAlign: "center",
              fontSize: 10.5,
              color: c.axis,
            }}
          >
            {l}
          </Text>
        ) : null,
      )}
    </View>
  );
}

/** The tapped / scrubbed value above a chart (the website's hover tooltip). */
export function ChartReadout({ label, value, color, extra, placeholder = "Tap a bar for details" }: { label?: string | null; value?: string | null; color?: string; extra?: string | null; placeholder?: string }) {
  return (
    <View className="mb-2 h-6 flex-row items-center gap-2">
      {label ? (
        <>
          {color ? <View className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} /> : null}
          <Text numberOfLines={1} className="shrink text-xs text-muted-foreground">
            {label}
          </Text>
          <Text className="text-[14px] font-semibold tabular-nums">{value}</Text>
          {extra ? <Text className="text-xs text-muted-foreground tabular-nums">{extra}</Text> : null}
        </>
      ) : (
        <Text className="text-[12px] text-muted-foreground/80">{placeholder}</Text>
      )}
    </View>
  );
}

/** Tooltip card for line charts (gifted-charts pointer label). */
export function PointerCard({ label, rows }: { label?: string; rows: { name: string; value: string; color?: string }[] }) {
  return (
    <View className="min-w-[132px] rounded-xl border border-border bg-card px-3 py-2" style={{ shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 10, elevation: 6 }}>
      {label ? <Text className="mb-1 text-[12px] font-medium text-muted-foreground">{label}</Text> : null}
      {rows.map((r) => (
        <View key={r.name} className="flex-row items-center gap-2">
          {r.color ? <View className="h-2 w-2 rounded-full" style={{ backgroundColor: r.color }} /> : null}
          <Text numberOfLines={1} className="flex-1 text-[12px] text-foreground/80">
            {r.name}
          </Text>
          <Text className="text-xs font-semibold tabular-nums">{r.value}</Text>
        </View>
      ))}
    </View>
  );
}

/** An empty chart. Without a message it says "No expenses" with the page's period ("…this month"): see PeriodProvider. */
export function ChartEmpty({ message, className }: { message?: string; className?: string }) {
  const period = usePeriodWords();
  message ??= `No expenses ${period}`;
  return (
    <View className={cn("h-[240px] items-center justify-center gap-2 rounded-lg border border-dashed border-border", className)}>
      <Icon as={BarChart3} size={24} className="text-muted-foreground/60" />
      <Text className="px-4 text-center text-sm text-muted-foreground">{message}</Text>
    </View>
  );
}

/** Simple legend row (identity never by colour alone: always next to a name). */
export function LegendRow({ items }: { items: { label: string; color: string }[] }) {
  return (
    <View className="flex-row flex-wrap items-center gap-x-4 gap-y-1.5">
      {items.map((i) => (
        <View key={i.label} className="flex-row items-center gap-1.5">
          <View className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: i.color }} />
          <Text className="text-xs text-muted-foreground">{i.label}</Text>
        </View>
      ))}
    </View>
  );
}
