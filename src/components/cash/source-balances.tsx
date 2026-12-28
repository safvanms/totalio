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
 * One account as a compact 50px row: icon, name with the spent bar, and the balance with what was spent. Used by
 * Income & Expense › Accounts for a chosen period. `spent` is measured against what it had: added plus or minus moved.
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
    <Card className={cn("relative flex h-[50px] items-center gap-2.5 overflow-hidden rounded-xl px-3", tone.card, negative && "border-destructive/40")}>
      <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", tone.chip)}>
        <tone.Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-medium leading-tight">{label}</p>
        <div className="mt-1 flex items-center gap-2">
          <div className="h-1 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
            <div
              className={cn("h-full rounded-full", negative ? "bg-destructive" : share >= 0.85 ? "bg-warning" : tone.bar)}
              style={{ width: `${Math.max(share > 0 ? 3 : 0, pct)}%` }}
            />
          </div>
          <span className="shrink-0 text-[10px] text-muted-foreground tabular">{negative ? "Overspent" : `${pct}% spent`}</span>
        </div>
      </div>
      <div className="shrink-0 text-right">
        <p className={cn("text-sm font-semibold leading-tight tracking-tight tabular", negative && "text-destructive")}>{money(balance)}</p>
        <p className="mt-0.5 text-[10px] text-muted-foreground tabular">{money(spent)} spent</p>
      </div>
      {actions}
    </Card>
  );
}
