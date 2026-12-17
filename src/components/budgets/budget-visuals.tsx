"use client";

import { ChartNoAxesCombined, PiggyBank, ShieldAlert, ShieldCheck } from "lucide-react";
import { getCategoryIcon } from "@/lib/constants";
import { useFormat } from "@/hooks/use-settings";
import type { BudgetAnalysis, BudgetStatus } from "@/lib/budget";
import { cn } from "@/lib/utils";

/*
 * Visual building blocks of the budget cards: the category's colour and tints,
 * the icon tile, a progress ring, a bar with a dot at its end, and the
 * "Stay on track!" banner.
 */

export interface Hue {
  /** Solid colour */
  c: string;
  /** The colour at an opacity (0–1) */
  a: (alpha: number) => string;
}

const PRIMARY_HUE: Hue = { c: "hsl(var(--primary))", a: (x) => `hsl(var(--primary) / ${x})` };

/** A category's colour (#rrggbb), or the brand colour for the overall budget. */
export function hueOf(color: string | null | undefined): Hue {
  if (!color || !/^#[0-9a-f]{6}$/i.test(color)) return PRIMARY_HUE;
  return { c: color, a: (x) => color + Math.round(Math.min(1, Math.max(0, x)) * 255).toString(16).padStart(2, "0") };
}

export const budgetHue = (a: BudgetAnalysis) => hueOf(a.category?.color);

/** Status as a colour for rings and bars (always shown with an icon + word elsewhere). */
export const STATUS_HUE: Record<BudgetStatus, Hue> = {
  over: { c: "hsl(var(--destructive))", a: (x) => `hsl(var(--destructive) / ${x})` },
  risk: { c: "hsl(var(--warning))", a: (x) => `hsl(var(--warning) / ${x})` },
  warning: { c: "hsl(var(--warning))", a: (x) => `hsl(var(--warning) / ${x})` },
  ok: { c: "hsl(var(--success))", a: (x) => `hsl(var(--success) / ${x})` },
  upcoming: { c: "hsl(var(--muted-foreground))", a: (x) => `hsl(var(--muted-foreground) / ${x})` },
};

/** Large rounded icon tile in the budget's colour. */
export function BudgetIconTile({ a, className, iconClassName }: { a: BudgetAnalysis; className?: string; iconClassName?: string }) {
  const h = budgetHue(a);
  const Icon = a.category ? getCategoryIcon(a.category.icon) : PiggyBank;
  return (
    <span
      aria-hidden
      className={cn("flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl", className)}
      style={{ backgroundColor: h.a(0.14), color: h.c, boxShadow: `inset 0 0 0 1px ${h.a(0.12)}` }}
    >
      <Icon className={cn("h-7 w-7", iconClassName)} strokeWidth={1.9} />
    </span>
  );
}

const clamp = (n: number) => (Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 100);

/**
 * Donut ring: the share used, from twelve o'clock. Size it with the class
 * (h-/w-); the stroke is in units of a 100-wide box.
 */
export function Ring({
  pct,
  color,
  track,
  stroke = 9,
  dot,
  className,
  label,
  children,
}: {
  pct: number;
  color: string;
  track: string;
  stroke?: number;
  /** A dot at the end of the arc (shown at the top when nothing is used) */
  dot?: boolean;
  className?: string;
  label: string;
  children?: React.ReactNode;
}) {
  const fill = clamp(pct);
  const r = 50 - stroke / 2 - (dot ? 2 : 0);
  const len = 2 * Math.PI * r;
  const angle = (fill / 100) * 2 * Math.PI;
  const dx = 50 + r * Math.sin(angle);
  const dy = 50 - r * Math.cos(angle);
  return (
    <div className={cn("relative shrink-0", className)} role="img" aria-label={label}>
      <svg viewBox="0 0 100 100" className="h-full w-full">
        <circle cx="50" cy="50" r={r} fill="none" stroke={track} strokeWidth={stroke} />
        {fill > 0 && (
          <circle
            cx="50"
            cy="50"
            r={r}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${(len * fill) / 100} ${len}`}
            transform="rotate(-90 50 50)"
            className="transition-[stroke-dasharray] duration-700 ease-out"
          />
        )}
        {dot && <circle cx={dx} cy={dy} r={stroke * 0.62} fill={color} />}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}

/** Progress bar with a round dot where the fill ends. */
export function DotBar({ pct, color, track, className, label, dot = true }: { pct: number; color: string; track: string; className?: string; label: string; dot?: boolean }) {
  const fill = clamp(pct);
  return (
    <div
      className={cn("relative h-2 w-full rounded-full", className)}
      style={{ backgroundColor: track }}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(fill)}
    >
      <div className="h-full rounded-full transition-[width] duration-700 ease-out" style={{ width: `${fill}%`, backgroundColor: color }} />
      {dot && (
        <span
          aria-hidden
          className="absolute top-1/2 h-3.5 w-3.5 -translate-y-1/2 rounded-full shadow-sm ring-2 ring-card transition-[left] duration-700 ease-out"
          style={{ backgroundColor: color, left: `clamp(0px, calc(${fill}% - 7px), calc(100% - 14px))` }}
        />
      )}
    </div>
  );
}

/** "Stay on track! You have ₹248.09 left for today." (or the overspent version) */
export function StayOnTrack({ left, scope = "today", className }: { left: number; scope?: "today" | "month"; className?: string }) {
  const { money } = useFormat();
  const over = left < 0;
  const when = scope === "today" ? "today" : "this month";
  const Shield = over ? ShieldAlert : ShieldCheck;
  return (
    <div
      className={cn(
        "relative flex min-w-0 items-center gap-3 overflow-hidden rounded-2xl border px-4 py-3.5 sm:gap-4 sm:px-5",
        over ? "border-destructive/15 bg-gradient-to-r from-destructive/[0.08] to-destructive/[0.04]" : "border-primary/10 bg-gradient-to-r from-primary/[0.10] via-primary/[0.06] to-primary/[0.12]",
        className,
      )}
      role="status"
    >
      <span aria-hidden className={cn("pointer-events-none absolute -bottom-12 right-2 h-28 w-28 rounded-full", over ? "bg-destructive/[0.07]" : "bg-primary/[0.08]")} />
      <span aria-hidden className={cn("pointer-events-none absolute -right-10 -top-10 h-28 w-28 rounded-full", over ? "bg-destructive/[0.05]" : "bg-primary/[0.07]")} />
      <Shield className={cn("relative h-9 w-9 shrink-0", over ? "text-destructive" : "text-primary")} strokeWidth={1.8} aria-hidden />
      <span aria-hidden className={cn("relative h-10 w-px shrink-0", over ? "bg-destructive/25" : "bg-primary/25")} />
      <div className="relative min-w-0 flex-1">
        <p className={cn("font-bold leading-tight", over ? "text-destructive" : "text-primary")}>{over ? `Over budget ${when}` : "Stay on track!"}</p>
        <p className="mt-0.5 text-sm text-muted-foreground">
          {over ? (
            <>
              You&apos;ve spent <span className="tabular font-semibold text-destructive">{money(-left)}</span> more than your budget {when}.
            </>
          ) : (
            <>
              You have <span className="tabular">{money(left)}</span> left for {when}.
            </>
          )}
        </p>
      </div>
      <ChartNoAxesCombined className={cn("relative h-8 w-8 shrink-0", over ? "text-destructive" : "text-primary")} strokeWidth={2.2} aria-hidden />
    </div>
  );
}

/* Health gauge ------------------------------------------------------------------ */

/** Score bands of the health gauge, low to high, matching the words Off track (< 50), Needs attention (< 80) and Healthy. */
export const GAUGE_BANDS = [
  { from: 0, to: 30, color: "#ef4444" },
  { from: 30, to: 50, color: "#f97316" },
  { from: 50, to: 80, color: "#facc15" },
  { from: 80, to: 100, color: "#22c55e" },
] as const;

/** A point on the gauge's half circle (centre 100,100 in a 200×116 box) for a score of 0–100. */
export function gaugePoint(score: number, r: number): [number, number] {
  const t = Math.PI * (1 - Math.min(100, Math.max(0, score)) / 100);
  return [100 + r * Math.cos(t), 100 - r * Math.sin(t)];
}

export const healthWord = (h: number) => (h >= 80 ? "Healthy" : h >= 50 ? "Needs attention" : "Off track");

/** Half speedometer: red → orange → yellow → green bands, lit up to the score, with a needle at it. */
export function HealthGauge({ score, className }: { score: number | null; className?: string }) {
  const R = 80;
  const arc = (a: number, b: number) => {
    const [x1, y1] = gaugePoint(a, R);
    const [x2, y2] = gaugePoint(b, R);
    return `M ${x1} ${y1} A ${R} ${R} 0 0 1 ${x2} ${y2}`;
  };
  const tip = score === null ? null : gaugePoint(score, R - 20);
  const band = score === null ? null : GAUGE_BANDS.find((b) => score <= b.to) ?? GAUGE_BANDS[3];
  return (
    <div className={cn("flex flex-col items-center", className)} role="img" aria-label={score === null ? "Budget health: no score yet" : `Budget health ${score} out of 100: ${healthWord(score)}`}>
      <svg viewBox="0 0 200 116" className="w-full max-w-[16rem]" aria-hidden>
        {GAUGE_BANDS.map((b, i) => (
          <path
            key={b.from}
            d={arc(b.from + (i ? 0.8 : 0), b.to - (i < GAUGE_BANDS.length - 1 ? 0.8 : 0))}
            fill="none"
            stroke={b.color}
            strokeWidth={16}
            opacity={score !== null && score >= b.from ? 1 : 0.22}
          />
        ))}
        <text x="20" y="114" textAnchor="middle" className="fill-muted-foreground text-[9px]">
          0
        </text>
        <text x="180" y="114" textAnchor="middle" className="fill-muted-foreground text-[9px]">
          100
        </text>
        {tip && (
          <g className="text-foreground">
            <line x1="100" y1="100" x2={tip[0]} y2={tip[1]} stroke="currentColor" strokeWidth={4} strokeLinecap="round" />
            <circle cx="100" cy="100" r="8" fill="currentColor" />
            <circle cx="100" cy="100" r="3" className="fill-card" />
          </g>
        )}
      </svg>
      {score === null ? (
        <p className="mt-1 text-sm text-muted-foreground">No score yet</p>
      ) : (
        <p className="mt-1 text-center leading-tight">
          <span className="tabular text-2xl font-bold">{score}</span>
          <span className="text-sm text-muted-foreground">/100</span>
          <span className="block text-sm font-semibold" style={{ color: band!.color === "#facc15" ? "#ca8a04" : band!.color }}>
            {healthWord(score)}
          </span>
        </p>
      )}
    </div>
  );
}
