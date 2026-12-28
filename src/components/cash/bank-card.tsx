"use client";

import Link from "next/link";
import { Plus } from "lucide-react";
import { useFormat } from "@/hooks/use-settings";
import { useIsBusiness } from "@/hooks/use-terms";
import { bankCardLook, type BankCardLook, type CardPattern } from "@/lib/bank-cards";
import type { SourceLike } from "@/lib/sources";
import { cn } from "@/lib/utils";

/** The pattern drawn faintly over a card (white, on the right side). */
export function CardPatternArt({ pattern, className }: { pattern: CardPattern; className?: string }) {
  const common = { fill: "none", stroke: "white", strokeWidth: 1.4 } as const;
  return (
    <svg viewBox="0 0 200 120" preserveAspectRatio="xMaxYMid slice" aria-hidden className={cn("pointer-events-none absolute inset-0 h-full w-full", className)}>
      {pattern === "waves" &&
        [0, 1, 2, 3, 4, 5].map((i) => <path key={i} {...common} strokeOpacity={0.16 - i * 0.018} d={`M40 ${130 - i * 14} C 90 ${70 - i * 14}, 130 ${150 - i * 14}, 210 ${60 - i * 14}`} />)}
      {pattern === "rings" && [26, 44, 62, 80].map((r, i) => <circle key={r} {...common} cx={176} cy={18} r={r} strokeOpacity={0.2 - i * 0.04} />)}
      {pattern === "diagonal" && (
        <>
          <path d="M120 -10 L210 -10 L210 130 L60 130 Z" fill="white" fillOpacity={0.06} />
          <path d="M150 -10 L210 -10 L210 130 L100 130 Z" fill="white" fillOpacity={0.06} />
          <path {...common} strokeOpacity={0.14} d="M90 130 L200 -10" />
        </>
      )}
      {pattern === "grid" &&
        Array.from({ length: 5 }).flatMap((_, r) =>
          Array.from({ length: 5 }).map((__, c) => <rect key={`${r}-${c}`} x={118 + c * 16} y={14 + r * 16} width={9} height={9} rx={2} fill="white" fillOpacity={0.05 + ((r + c) % 3) * 0.025} />),
        )}
      {pattern === "arcs" && (
        <>
          <path {...common} strokeWidth={14} strokeOpacity={0.08} d="M110 140 A 90 90 0 0 1 200 50" />
          <path {...common} strokeWidth={8} strokeOpacity={0.1} d="M140 140 A 60 60 0 0 1 200 80" />
          <path {...common} strokeOpacity={0.18} d="M90 140 A 110 110 0 0 1 200 30" />
        </>
      )}
    </svg>
  );
}

/** The badge on a card: the bank's initials (not its logo). */
export function CardMark({ look, className }: { look: BankCardLook; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white font-extrabold tracking-tight shadow-[0_4px_12px_-4px_rgba(0,0,0,0.45)]", look.mark.length > 2 ? "text-[11px]" : "text-sm", className)}
      style={{ color: look.colors[1] }}
    >
      {look.mark}
    </span>
  );
}

export const cardBackground = (look: BankCardLook) => ({
  backgroundImage: `radial-gradient(120% 90% at 0% 0%, rgba(255,255,255,0.16), transparent 55%), linear-gradient(135deg, ${look.colors[0]} 0%, ${look.colors[1]} 55%, ${look.colors[2]} 100%)`,
  boxShadow: `0 18px 36px -18px ${look.colors[1]}cc`,
});

/**
 * An account as a debit-card style card: bank name and badge, the kind of account,
 * how much of what it had is spent, and the balance. The whole card opens the
 * account's page (`href`); "Add money" adds money straight to this account.
 */
export function BankCard({
  source,
  balance,
  share,
  href,
  onAddMoney,
  actions,
  className,
}: {
  source: SourceLike;
  balance: number;
  /** Spent ÷ what it had, 0–1 */
  share: number;
  href?: string;
  onAddMoney?: () => void;
  actions?: React.ReactNode;
  className?: string;
}) {
  const { money } = useFormat();
  const business = useIsBusiness();
  const look = bankCardLook(source);
  const cash = source.sourceType !== "BANK";
  const negative = balance < 0;
  const pct = Math.round(Math.min(1, Math.max(0, share)) * 100);
  const kind = cash ? "Wallet" : business ? "Business Account" : "Bank Account";
  return (
    <article
      className={cn("group relative isolate flex min-h-[172px] flex-col overflow-hidden rounded-[22px] p-4 text-white transition-transform duration-300 xs:p-5 sm:min-h-[188px]", href && "hover:-translate-y-0.5", className)}
      style={cardBackground(look)}
    >
      <CardPatternArt pattern={look.pattern} className="-z-10" />
      {/* The whole card is the link; the buttons sit above it. */}
      {href && <Link href={href} aria-label={`Open ${look.name}`} className="absolute inset-0 z-0 rounded-[22px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:ring-offset-2 focus-visible:ring-offset-background" />}

      <div className="pointer-events-none relative z-10 flex items-start gap-3">
        <CardMark look={look} />
        <div className="min-w-0 flex-1 pt-0.5">
          <p className="truncate text-[15px] font-bold uppercase tracking-wide sm:text-base">{look.name}</p>
          <span className="mt-1.5 inline-flex rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-medium ring-1 ring-inset ring-white/20 backdrop-blur-sm">{kind}</span>
        </div>
        <div className="pointer-events-auto flex shrink-0 items-center gap-1">
          {onAddMoney && (
            <button
              type="button"
              onClick={onAddMoney}
              className="inline-flex h-8 items-center gap-1 rounded-full bg-white/95 px-3 text-xs font-semibold shadow-[0_6px_16px_-6px_rgba(0,0,0,0.5)] transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
              style={{ color: look.colors[1] }}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden /> Add money
            </button>
          )}
          {actions}
        </div>
      </div>

      <div className="pointer-events-none relative z-10 mt-auto flex items-end gap-4 pt-6">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-white/85">{negative ? "Overspent" : `${pct}% spent`}</p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/20" aria-hidden>
            <div className="h-full rounded-full" style={{ width: `${pct > 0 ? Math.max(3, pct) : 0}%`, backgroundColor: negative ? "#fca5a5" : look.accent }} />
          </div>
        </div>
        <span aria-hidden className="h-9 w-px shrink-0 bg-white/30" />
        <p className={cn("tabular shrink-0 text-[26px] font-bold leading-none tracking-tight sm:text-[28px]", negative && "text-rose-100")}>{money(balance)}</p>
      </div>
    </article>
  );
}
