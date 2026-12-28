"use client";

import { useId } from "react";
import Link from "next/link";
import { useUser } from "@/components/auth/user-context";
import { useFormat } from "@/hooks/use-settings";
import { useIsBusiness } from "@/hooks/use-terms";
import { bankCardLook, cardTheme, CARD_CREAM, CARD_GOLD, CARD_LINES, CARD_RATIO, CARD_WAVES, type BankCardLook } from "@/lib/bank-cards";
import type { SourceLike } from "@/lib/sources";
import { cn } from "@/lib/utils";

const SERIF = { fontFamily: 'Georgia, "Times New Roman", ui-serif, serif' } as const;

/** The waves and gold lines on the right of a card. */
function CardArt({ look }: { look: BankCardLook }) {
  const id = useId().replace(/:/g, "");
  const theme = cardTheme(look);
  return (
    <svg viewBox="0 0 1160 730" preserveAspectRatio="xMaxYMin slice" aria-hidden className="pointer-events-none absolute inset-0 -z-10 h-full w-full">
      <defs>
        {theme.waves.map(([a, b], i) => (
          <linearGradient key={i} id={`${id}w${i}`} x1="0" y1="0" x2="0.4" y2="1">
            <stop offset="0" stopColor={a} />
            <stop offset="1" stopColor={b} />
          </linearGradient>
        ))}
      </defs>
      {CARD_LINES.map((d, i) => (
        <path key={i} d={d} fill="none" stroke={CARD_GOLD} strokeWidth={1.3} strokeOpacity={0.16 + (i % 5) * 0.05} />
      ))}
      {CARD_WAVES.map((d, i) => (
        <path key={i} d={d} fill={`url(#${id}w${i})`} stroke={CARD_CREAM} strokeWidth={6} strokeLinejoin="round" />
      ))}
    </svg>
  );
}

/** The round cream badge with the bank's initials (not its logo). */
export function CardMark({ look, className }: { look: BankCardLook; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-full font-bold tracking-tight", look.mark.length > 2 ? "text-[12px]" : "text-[15px]", className)}
      style={{ ...SERIF, backgroundColor: CARD_CREAM, color: cardTheme(look).background[1] }}
    >
      {look.mark}
    </span>
  );
}

/**
 * An account as a debit card: badge and bank name, the plan (Business / General),
 * a bar of how much of what it had is spent, the person's name and the balance.
 * The whole card opens the account's page (`href`).
 */
export function BankCard({
  source,
  balance,
  share,
  href,
  actions,
  className,
}: {
  source: SourceLike;
  balance: number;
  /** Spent ÷ what it had, 0–1 */
  share: number;
  href?: string;
  actions?: React.ReactNode;
  className?: string;
}) {
  const { money } = useFormat();
  const business = useIsBusiness();
  const user = useUser();
  const look = bankCardLook(source);
  const theme = cardTheme(look);
  const negative = balance < 0;
  const pct = Math.round(Math.min(1, Math.max(0, share)) * 100);
  const holder = (user.name.trim() || user.email.split("@")[0]).toUpperCase();
  return (
    <article
      className={cn("group relative isolate flex flex-col overflow-hidden rounded-[20px] p-[6%] text-white transition-transform duration-300", href && "hover:-translate-y-0.5", className)}
      style={{
        aspectRatio: CARD_RATIO,
        backgroundImage: `linear-gradient(135deg, ${theme.background[0]}, ${theme.background[1]})`,
        boxShadow: `0 18px 36px -18px ${theme.background[1]}`,
      }}
    >
      <CardArt look={look} />
      {/* The whole card is the link; the menu sits above it. */}
      {href && <Link href={href} aria-label={`Open ${look.name}`} className="absolute inset-0 z-0 rounded-[20px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:ring-offset-2 focus-visible:ring-offset-background" />}

      <div className="pointer-events-none relative z-10 flex items-center gap-3">
        <CardMark look={look} />
        <p className="min-w-0 flex-1 truncate text-[19px] leading-tight sm:text-xl" style={SERIF}>
          {look.name}
        </p>
        {actions && <div className="pointer-events-auto -mr-2 shrink-0">{actions}</div>}
      </div>

      <span className="pointer-events-none absolute right-[7%] top-[33%] z-10 rounded-[50%] bg-white px-3 py-1 text-[11px] font-medium text-slate-800 shadow-sm">{business ? "Business" : "General"}</span>

      <div className="pointer-events-none relative z-10 mt-auto flex items-end gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex max-w-[78%] items-center gap-2">
            <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/15" aria-hidden>
              <div className="h-full rounded-full" style={{ width: `${pct > 0 ? Math.max(3, pct) : 0}%`, backgroundColor: negative ? "#fca5a5" : CARD_CREAM }} />
            </div>
            <span className="shrink-0 text-[10px] text-white/70">{negative ? "Overspent" : `${pct}% spent`}</span>
          </div>
          <p className="mt-2 truncate text-[15px] tracking-wide sm:text-base" style={SERIF}>
            {holder}
          </p>
        </div>
        <p className={cn("tabular shrink-0 text-[28px] leading-none sm:text-[30px]", negative && "text-rose-200")} style={{ ...SERIF, color: negative ? undefined : CARD_CREAM }}>
          {money(balance)}
        </p>
      </div>
    </article>
  );
}
