"use client";

import { useMemo } from "react";
import { Card } from "@/components/ui/primitives";
import { accountSlug } from "@/lib/bank-cards";
import { useDialogs } from "@/stores/dialog-store";
import { BankCard } from "./bank-card";
import { useFormat } from "@/hooks/use-settings";
import { balancesBySource, type CashPosition, type SourceBalance } from "@/lib/cash";
import type { ExpensePoint } from "@/lib/types";
import { cn } from "@/lib/utils";
import type { SourceStyle } from "./source-style";

/** What an account had this period (added plus or minus transfers), and the share of it spent. */
export function spentShare(r: Pick<SourceBalance, "added" | "transferredIn" | "transferredOut" | "spent">) {
  const had = r.added + r.transferredIn - r.transferredOut;
  return had > 0 ? Math.min(1, Math.max(0, r.spent / had)) : r.spent > 0 ? 1 : 0;
}

/**
 * Account page: each place the money is kept (cash in hand, each bank) as a
 * debit-card style card with this period's balance. Tapping a card opens that
 * account's page; Add money on a card adds money straight to it.
 */
export function SourceBalancesCard({ position, points, className }: { position: CashPosition; points: ExpensePoint[]; className?: string }) {
  const rows = useMemo(() => balancesBySource(position, points), [position, points]);
  const openCash = useDialogs((s) => s.openCash);
  if (position.state !== "active" || rows.length === 0) return null;
  return (
    <section id="balance-by-account" className={className} aria-label="Your accounts">
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-5 xl:grid-cols-3">
        {rows.map((r) => (
          <li key={r.key}>
            <BankCard
              source={r}
              balance={r.balance}
              share={spentShare(r)}
              href={`/cash/${accountSlug(r.key)}`}
              onAddMoney={() => openCash(null, { sourceType: r.sourceType, bankName: r.bankName })}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * One account's tile: balance, money added and moved, and the spent bar. Also used by Income & Expense › Accounts
 * for a chosen period. `spent` is measured against what it had: added plus or minus what was moved.
 */
export function AccountTile({
  label,
  tone,
  balance,
  added,
  moved,
  spent,
  actions,
}: {
  label: string;
  tone: SourceStyle;
  balance: number;
  added: number;
  moved: number;
  spent: number;
  actions?: React.ReactNode;
}) {
  const { money } = useFormat();
  const negative = balance < 0;
  const had = added + moved;
  const share = had > 0 ? Math.min(1, Math.max(0, spent / had)) : spent > 0 ? 1 : 0;
  const pct = Math.round(share * 100);
  return (
    <Card className={cn("relative h-full overflow-hidden p-3 xs:p-4 sm:p-5", tone.card, negative && "border-destructive/40")}>
      <span aria-hidden className={cn("pointer-events-none absolute -right-10 -top-10 h-28 w-28 rounded-full blur-2xl", tone.glow)} />
      <div className="relative flex min-w-0 items-center gap-2.5">
        <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg sm:h-9 sm:w-9 sm:rounded-xl", tone.chip)}>
          <tone.Icon className="h-4 w-4 sm:h-[18px] sm:w-[18px]" />
        </span>
        <p className="truncate text-[13px] font-medium sm:text-sm">{label}</p>
        {actions}
      </div>

      <p className={cn("relative mt-3 truncate text-lg font-semibold tracking-tight tabular xs:text-xl sm:text-2xl", negative && "text-destructive")}>
        {money(balance)}
      </p>
      <p className="relative mt-0.5 truncate text-[11px] text-muted-foreground sm:text-xs">
        {money(added)} added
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
        <span className="shrink-0 font-medium text-foreground tabular">{money(spent)}</span>
      </p>
    </Card>
  );
}
