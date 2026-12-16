"use client";

import { useCallback } from "react";
import { create } from "zustand";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from "@/components/ui/overlays";
import { useFormat } from "@/hooks/use-settings";
import { fundsShortfalls, type Shortfall } from "@/lib/cash";
import type { MoneySource } from "@/lib/sources";
import { useCashPosition } from "./cash-summary";

/*
 * "Not enough money" warning. Before an expense is saved, its amount is
 * checked against what's left in the account it's paid from (cash in hand or
 * a bank) in the current period. If it's more, a popup asks whether to save
 * it anyway. It's a warning, not a block: the money may simply not have been
 * entered yet.
 */

interface WarningState {
  shortfalls: Shortfall[] | null;
  resolve: ((ok: boolean) => void) | null;
  ask: (s: Shortfall[]) => Promise<boolean>;
  answer: (ok: boolean) => void;
}

const useWarning = create<WarningState>()((set, get) => ({
  shortfalls: null,
  resolve: null,
  ask: (shortfalls) =>
    new Promise<boolean>((resolve) => {
      get().resolve?.(false);
      set({ shortfalls, resolve });
    }),
  answer: (ok) => {
    get().resolve?.(ok);
    set({ shortfalls: null, resolve: null });
  },
}));

type Row = { amount: number; expenseDate: string } & Partial<MoneySource>;

/**
 * Returns `confirmFunds(rows, { replacing })`: resolves true when the expenses
 * can be saved (enough money, nothing to check, or the user chose "Add anyway").
 */
export function useFundsCheck() {
  const { position, points, loading } = useCashPosition();
  const ask = useWarning((s) => s.ask);
  return useCallback(
    async (rows: Row[], opts: { replacing?: string | null } = {}) => {
      if (loading) return true;
      const short = fundsShortfalls(position, points, rows, opts);
      return short.length ? ask(short) : true;
    },
    [position, points, loading, ask],
  );
}

export function FundsWarningHost() {
  const { shortfalls, answer } = useWarning();
  const { money } = useFormat();
  const list = shortfalls ?? [];
  const one = list.length === 1 ? list[0] : null;
  return (
    <AlertDialog open={!!shortfalls} onOpenChange={(o) => !o && answer(false)}>
      <AlertDialogContent>
        <div className="flex gap-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-warning/15 text-warning">
            <AlertTriangle className="h-5 w-5" />
          </span>
          <div className="min-w-0 space-y-1.5">
            <AlertDialogTitle>{one ? `Not enough in ${one.label}` : "Not enough money in these accounts"}</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3">
                {one ? (
                  <p>
                    This expense is <span className="font-medium text-foreground tabular">{money(one.needed)}</span>, but{" "}
                    {one.label} has <span className="font-medium text-foreground tabular">{money(Math.max(0, one.available))}</span> left
                    {one.available < 0 ? " (it's already overspent)" : ""}. It will be{" "}
                    <span className="font-medium text-destructive tabular">{money(one.short)}</span> short.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {list.map((s) => (
                      <li key={s.key} className="flex flex-wrap justify-between gap-x-3 rounded-lg bg-muted/60 px-3 py-2 text-sm">
                        <span className="font-medium text-foreground">{s.label}</span>
                        <span className="tabular">
                          {money(Math.max(0, s.available))} left · needs {money(s.needed)} ·{" "}
                          <span className="font-medium text-destructive">{money(s.short)} short</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <p>Add money or move some from another account first, or save it anyway.</p>
              </div>
            </AlertDialogDescription>
          </div>
        </div>
        <div className="flex flex-row flex-wrap justify-end gap-2 [&>*]:min-w-fit [&>*]:flex-1 sm:[&>*]:flex-none">
          <AlertDialogCancel asChild>
            <Button variant="outline">Go back</Button>
          </AlertDialogCancel>
          <Button onClick={() => answer(true)}>Add anyway</Button>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
