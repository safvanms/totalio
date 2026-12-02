"use client";

import { useMemo } from "react";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/primitives";
import { useFormat } from "@/hooks/use-settings";
import { balancesBySource, type CashPosition } from "@/lib/cash";
import type { ExpensePoint } from "@/lib/types";
import { cn } from "@/lib/utils";
import { SourceIcon } from "./source-fields";

/**
 * Account page: the current period's balance in each place the money is kept
 * (cash in hand, each bank). The dashboard keeps showing the combined total.
 */
export function SourceBalancesCard({ position, points, className }: { position: CashPosition; points: ExpensePoint[]; className?: string }) {
  const { money } = useFormat();
  const rows = useMemo(() => balancesBySource(position, points), [position, points]);
  if (position.state !== "active" || rows.length === 0) return null;
  return (
    <Card className={cn("overflow-hidden", className)}>
      <CardHeader>
        <CardTitle>Balance by account</CardTitle>
        <CardDescription>What&apos;s left in each place for the current period. Expenses come out of the account they were paid from.</CardDescription>
      </CardHeader>
      <ul className="grid gap-px border-t bg-border sm:grid-cols-2 xl:grid-cols-3">
        {rows.map((r) => {
          const share = r.added > 0 ? Math.min(1, Math.max(0, r.spent / r.added)) : 1;
          const negative = r.balance < 0;
          return (
            <li key={r.key} className="flex flex-col gap-2 bg-card px-4 py-3.5 sm:px-6">
              <div className="flex items-center gap-2.5">
                <span
                  className={cn(
                    "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                    r.sourceType === "BANK" ? "bg-sky-500/10 text-sky-600 dark:text-sky-400" : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
                  )}
                >
                  <SourceIcon source={r} className="h-4 w-4" />
                </span>
                <p className="min-w-0 flex-1 truncate text-sm font-medium">{r.label}</p>
                <span className={cn("shrink-0 text-base font-semibold tabular", negative && "text-destructive")}>{money(r.balance)}</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                <div
                  className={cn("h-full rounded-full", negative ? "bg-destructive" : share >= 0.85 ? "bg-warning" : "bg-emerald-500")}
                  style={{ width: `${Math.max(2, share * 100)}%` }}
                />
              </div>
              <p className="flex justify-between gap-2 text-xs text-muted-foreground">
                <span>{money(r.added)} added</span>
                <span>{money(r.spent)} spent</span>
              </p>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
