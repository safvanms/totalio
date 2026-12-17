import * as React from "react";
import { View, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Circle, Line, Path, Text as SvgText } from "react-native-svg";
import { ChartNoAxesCombined, PiggyBank, ShieldCheck, ShieldExclamationPoint } from "lucide-react-native";
import type { LucideIcon } from "lucide-react-native";
import { Icon, Text } from "~/components/ui";
import { useFormat } from "~/hooks/use-settings";
import { alpha, useTheme, type Palette } from "~/lib/theme";
import { cn } from "~/lib/utils";
import { getCategoryIcon } from "@/lib/constants";
import type { BudgetAnalysis, BudgetStatus } from "@/lib/budget";

/*
 * The website's budget-visuals.tsx: the budget's colour and tints, the icon
 * tile, a progress ring, a bar with a dot at its end, and the "Stay on track!"
 * banner. Colours are plain #rrggbb here (SVG and styles can't take classes).
 */

export interface Hue {
  /** Solid colour */
  c: string;
  /** The colour at an opacity (0–1) */
  a: (x: number) => string;
}

const hex = (c: string): Hue => ({ c, a: (x) => alpha(c, Math.min(1, Math.max(0, x))) });

/** A category's colour, or the brand colour for the overall budget. */
export function useBudgetHue(a: Pick<BudgetAnalysis, "category"> | null): Hue {
  const { colors } = useTheme();
  const c = a?.category?.color;
  return hex(c && /^#[0-9a-f]{6}$/i.test(c) ? c : colors.primary);
}

export const statusHue = (s: BudgetStatus, colors: Palette): Hue =>
  hex({ over: colors.destructive, risk: colors.warning, warning: colors.warning, ok: colors.success, upcoming: colors.mutedForeground }[s]);

/** Large rounded icon tile in the budget's colour. */
export function BudgetIconTile({ a, size = 56, radius = 16, iconSize = 28 }: { a: BudgetAnalysis; size?: number; radius?: number; iconSize?: number }) {
  const h = useBudgetHue(a);
  const I = (a.category ? getCategoryIcon(a.category.icon) : PiggyBank) as unknown as LucideIcon;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, borderRadius: radius, backgroundColor: h.a(0.14), borderWidth: 1, borderColor: h.a(0.12), alignItems: "center", justifyContent: "center" }}
    >
      <I color={h.c} size={iconSize} strokeWidth={1.9} />
    </View>
  );
}

const clamp = (n: number) => (Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 100);

/** Donut ring: the share used, from twelve o'clock. */
export function Ring({
  pct,
  color,
  track,
  size,
  stroke = 9,
  dot,
  label,
  style,
  children,
}: {
  pct: number;
  color: string;
  track: string;
  size: number;
  /** Stroke width in px */
  stroke?: number;
  /** A dot at the end of the arc (at the top when nothing is used) */
  dot?: boolean;
  label: string;
  style?: ViewStyle;
  children?: React.ReactNode;
}) {
  const fill = clamp(pct);
  const c = size / 2;
  const r = c - stroke / 2 - (dot ? stroke * 0.2 : 0);
  const len = 2 * Math.PI * r;
  const angle = (fill / 100) * 2 * Math.PI;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={[{ width: size, height: size }, style]}>
      <Svg width={size} height={size}>
        <Circle cx={c} cy={c} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        {fill > 0 ? (
          <Circle
            cx={c}
            cy={c}
            r={r}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${(len * fill) / 100} ${len}`}
            transform={`rotate(-90 ${c} ${c})`}
          />
        ) : null}
        {dot ? <Circle cx={c + r * Math.sin(angle)} cy={c - r * Math.cos(angle)} r={stroke * 0.62} fill={color} /> : null}
      </Svg>
      <View pointerEvents="none" className="absolute inset-0 items-center justify-center">
        {children}
      </View>
    </View>
  );
}

/** Progress bar with a round dot where the fill ends. */
export function DotBar({ pct, color, track, label, dot = true, height = 8, className }: { pct: number; color: string; track: string; label: string; dot?: boolean; height?: number; className?: string }) {
  const fill = clamp(pct);
  const [w, setW] = React.useState(0);
  const d = height + 6;
  return (
    <View
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(fill) }}
      className={cn("w-full justify-center", className)}
      style={{ height: dot ? d : height }}
    >
      <View className="w-full overflow-hidden rounded-full" style={{ height, backgroundColor: track }}>
        <View className="h-full rounded-full" style={{ width: `${fill}%`, backgroundColor: color }} />
      </View>
      {dot && w > 0 ? (
        <View
          className="absolute rounded-full border-2 border-card"
          style={{ width: d, height: d, backgroundColor: color, left: Math.min(w - d, Math.max(0, (w * fill) / 100 - d / 2)) }}
        />
      ) : null}
    </View>
  );
}

/** Soft brand-coloured gradient panel (the website's bg-gradient-to-r from-primary/…). */
export function TintPanel({ color, from = 0.12, to = 0.04, className, style, children }: { color: string; from?: number; to?: number; className?: string; style?: ViewStyle; children: React.ReactNode }) {
  return (
    <LinearGradient
      colors={[alpha(color, from), alpha(color, (from + to) / 2), alpha(color, to)]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[{ borderRadius: 16, borderWidth: 1, borderColor: alpha(color, 0.12), overflow: "hidden" }, style]}
    >
      <View className={className}>{children}</View>
    </LinearGradient>
  );
}

/** "Stay on track! You have ₹248.09 left for today." (or the overspent version) */
export function StayOnTrack({ left, scope = "today", className }: { left: number; scope?: "today" | "month"; className?: string }) {
  const { money } = useFormat();
  const { colors } = useTheme();
  const over = left < 0;
  const when = scope === "today" ? "today" : "this month";
  const c = over ? colors.destructive : colors.primary;
  return (
    <View className={className} accessibilityRole="summary">
      <TintPanel color={c} from={over ? 0.08 : 0.1} to={over ? 0.04 : 0.12} className="flex-row items-center gap-3 px-4 py-3.5">
        <View pointerEvents="none" className="absolute -bottom-12 right-2 h-28 w-28 rounded-full" style={{ backgroundColor: alpha(c, 0.07) }} />
        <View pointerEvents="none" className="absolute -right-10 -top-10 h-28 w-28 rounded-full" style={{ backgroundColor: alpha(c, 0.06) }} />
        <Icon as={over ? ShieldExclamationPoint : ShieldCheck} size={34} strokeWidth={1.8} color={c} />
        <View className="h-10 w-px" style={{ backgroundColor: alpha(c, 0.25) }} />
        <View className="min-w-0 flex-1">
          <Text className="font-bold leading-tight" style={{ color: c }}>
            {over ? `Over budget ${when}` : "Stay on track!"}
          </Text>
          <Text className="mt-0.5 text-sm text-muted-foreground">
            {over ? (
              <>
                You&apos;ve spent <Text className="text-sm font-semibold text-destructive">{money(-left)}</Text> more than your budget {when}.
              </>
            ) : (
              `You have ${money(left)} left for ${when}.`
            )}
          </Text>
        </View>
        <Icon as={ChartNoAxesCombined} size={30} strokeWidth={2.2} color={c} />
      </TintPanel>
    </View>
  );
}

/* Health gauge ------------------------------------------------------------------ */

/** Score bands of the health gauge, low to high, matching the words Off track (< 50), Needs attention (< 80) and Healthy. */
const GAUGE_BANDS = [
  { from: 0, to: 30, color: "#ef4444" },
  { from: 30, to: 50, color: "#f97316" },
  { from: 50, to: 80, color: "#facc15" },
  { from: 80, to: 100, color: "#22c55e" },
] as const;

/** A point on the gauge's half circle (centre 100,100 in a 200×116 box) for a score of 0–100. */
function gaugePoint(score: number, r: number): [number, number] {
  const t = Math.PI * (1 - Math.min(100, Math.max(0, score)) / 100);
  return [100 + r * Math.cos(t), 100 - r * Math.sin(t)];
}

export const healthWord = (h: number) => (h >= 80 ? "Healthy" : h >= 50 ? "Needs attention" : "Off track");

/** Half speedometer: red → orange → yellow → green bands, lit up to the score, with a needle at it. */
export function HealthGauge({ score, className }: { score: number | null; className?: string }) {
  const { colors } = useTheme();
  const R = 80;
  const arc = (a: number, b: number) => {
    const [x1, y1] = gaugePoint(a, R);
    const [x2, y2] = gaugePoint(b, R);
    return `M ${x1} ${y1} A ${R} ${R} 0 0 1 ${x2} ${y2}`;
  };
  const tip = score === null ? null : gaugePoint(score, R - 20);
  const band = score === null ? null : (GAUGE_BANDS.find((b) => score <= b.to) ?? GAUGE_BANDS[3]);
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={score === null ? "Budget health: no score yet" : `Budget health ${score} out of 100: ${healthWord(score)}`}
      className={cn("items-center", className)}
    >
      <View style={{ width: "100%", maxWidth: 256, aspectRatio: 200 / 116 }}>
        <Svg width="100%" height="100%" viewBox="0 0 200 116">
          {GAUGE_BANDS.map((b, i) => (
            <Path
              key={b.from}
              d={arc(b.from + (i ? 0.8 : 0), b.to - (i < GAUGE_BANDS.length - 1 ? 0.8 : 0))}
              fill="none"
              stroke={b.color}
              strokeWidth={16}
              opacity={score !== null && score >= b.from ? 1 : 0.22}
            />
          ))}
          <SvgText x="20" y="114" textAnchor="middle" fontSize={9} fill={colors.mutedForeground}>
            0
          </SvgText>
          <SvgText x="180" y="114" textAnchor="middle" fontSize={9} fill={colors.mutedForeground}>
            100
          </SvgText>
          {tip ? (
            <>
              <Line x1="100" y1="100" x2={tip[0]} y2={tip[1]} stroke={colors.foreground} strokeWidth={4} strokeLinecap="round" />
              <Circle cx="100" cy="100" r="8" fill={colors.foreground} />
              <Circle cx="100" cy="100" r="3" fill={colors.card} />
            </>
          ) : null}
        </Svg>
      </View>
      {score === null ? (
        <Text className="mt-1 text-sm text-muted-foreground">No score yet</Text>
      ) : (
        <View className="mt-1 items-center">
          <Text className="leading-tight">
            <Text className="text-2xl font-bold">{score}</Text>
            <Text className="text-sm text-muted-foreground">/100</Text>
          </Text>
          <Text className="text-sm font-semibold" style={{ color: band!.color === "#facc15" ? "#ca8a04" : band!.color }}>
            {healthWord(score)}
          </Text>
        </View>
      )}
    </View>
  );
}
