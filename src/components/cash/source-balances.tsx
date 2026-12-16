"use client";

import { useMemo } from "react";
import { Card } from "@/components/ui/primitives";
import { useFormat } from "@/hooks/use-settings";
import { balancesBySource, type CashPosition, type SourceBalance } from "@/lib/cash";
import type { ExpensePoint } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useSourceStyle, type SourceStyle } from "./source-style";
import { BankActions } from "./bank-actions";

const COLS: Record<number, string> = { 1: "lg:grid-cols-2", 2: "lg:grid-cols-2", 3: "lg:grid-cols-3", 4: "lg:grid-cols-4" };

/**
 * Account page: the current period's balance in each place the money is kept
 * (cash in hand, each bank), one tile each. The dashboard keeps showing the combined total.
 */
export function SourceBalancesCard({ position, points, className }: { position: CashPosition; points: ExpensePoint[]; className?: string }) {
  const rows = useMemo(() => balancesBySource(position, points), [position, points]);
  const styleOf = useSourceStyle();
  if (position.state !== "active" || rows.length === 0) return null;
  return (
    <section id="balance-by-account" className={className} aria-label="Balance by account">
      {/* As many columns as accounts on big screens (up to 4), so the row has no gap. */}
      <ul className={cn("grid gap-3 sm:gap-5", rows.length === 1 ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-2", COLS[Math.min(rows.length, 4)])}>
        {rows.map((r, i) => (
          // Odd count on phones: the last tile takes the whole row instead of leaving a gap.
          <li key={r.key} className={cn(rows.length > 1 && rows.length % 2 === 1 && i === rows.length - 1 && "col-span-2 lg:col-span-1")}>
            <AccountTile row={r} tone={styleOf(r)} others={rows} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function AccountTile({ row: r, tone, others }: { row: SourceBalance; tone: SourceStyle; others: SourceBalance[] }) {
  const { money } = useFormat();
  const negative = r.balance < 0;
  // What it had to spend: money added plus/minus transfers.
  const had = r.added + r.transferredIn - r.transferredOut;
  const share = had > 0 ? Math.min(1, Math.max(0, r.spent / had)) : r.spent > 0 ? 1 : 0;
  const moved = r.transferredIn - r.transferredOut;
  const pct = Math.round(share * 100);
  return (
    <Card className={cn("relative h-full overflow-hidden p-3 xs:p-4 sm:p-5", tone.card, negative && "border-destructive/40")}>
      <span aria-hidden className={cn("pointer-events-none absolute -right-10 -top-10 h-28 w-28 rounded-full blur-2xl", tone.glow)} />
      <div className="relative flex min-w-0 items-center gap-2.5">
        <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg sm:h-9 sm:w-9 sm:rounded-xl", tone.chip)}>
          <tone.Icon className="h-4 w-4 sm:h-[18px] sm:w-[18px]" />
        </span>
        <p className="truncate text-[13px] font-medium sm:text-sm">{r.label}</p>
        {r.sourceType === "BANK" && <BankActions bank={r} others={others} />}
      </div>

      <p className={cn("relative mt-3 truncate text-lg font-semibold tracking-tight tabular xs:text-xl sm:text-2xl", negative && "text-destructive")}>
        {money(r.balance)}
      </p>
      <p className="relative mt-0.5 truncate text-[11px] text-muted-foreground sm:text-xs">
        {money(r.added)} added
        {moved !== 0 && (
          <span className={moved > 0 ? "text-success" : undefined}>
            {" "}
            · {moved > 0 ? "+" : "−"}
            {money(Math.abs(moved))} moved
          </span>
        )}
      </p>

      <div className="relative mt-3 h-1.5 overflow-hidden rounded-full bg-muted sm:h-2" aria-hidden>
        <div
          className={cn("h-full rounded-full", negative ? "bg-destructive" : share >= 0.85 ? "bg-warning" : tone.bar)}
          style={{ width: `${Math.max(share > 0 ? 3 : 0, pct)}%` }}
        />
      </div>
      <p className="relative mt-2 flex items-center justify-between gap-2 text-[11px] text-muted-foreground sm:text-xs">
        <span className="truncate">{negative ? "Overspent" : `${pct}% spent`}</span>
        <span className="shrink-0 font-medium text-foreground tabular">{money(r.spent)}</span>
      </p>
    </Card>
  );
}
