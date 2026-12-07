"use client";

import { useState } from "react";
import { Check, CircleAlert, CircleCheck, Plus, Search, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/select";
import { Input } from "@/components/ui/primitives";
import { CategoryIcon } from "@/components/shared/common";
import { fromMinor, toMinor } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { Category } from "@/lib/types";
import { MoneyInput } from "./expense-form-dialog";

export type SplitMode = "equal" | "custom";
export interface SplitState {
  /** Chosen categories, in the order they were picked. */
  ids: string[];
  mode: SplitMode;
  /** Typed amounts for the "123" mode, by category id. */
  amounts: Record<string, string>;
  /** Last row typed into: where the suggestion goes when no row is empty. */
  lastEdited: string | null;
}
export const emptySplit = (ids: string[] = []): SplitState => ({ ids, mode: "equal", amounts: {}, lastEdited: null });

/** The total shared out as evenly as possible; the odd paise go to the first rows. */
export function equalShares(total: number, n: number): number[] {
  if (n <= 0 || !(total > 0)) return Array(Math.max(0, n)).fill(0);
  const minor = toMinor(total);
  const base = Math.floor(minor / n);
  const extra = minor - base * n;
  return Array.from({ length: n }, (_, i) => fromMinor(base + (i < extra ? 1 : 0)));
}

/** Each category's amount, and whether the split is complete and adds up to the total. */
export function splitResult(s: SplitState, total: number) {
  const equal = equalShares(total, s.ids.length);
  const amounts = s.ids.map((id, i) => (s.mode === "equal" ? equal[i] : Number(s.amounts[id]) || 0));
  const assignedMinor = amounts.reduce((sum, a) => sum + toMinor(a), 0);
  const leftMinor = toMinor(total || 0) - assignedMinor;
  const ready = s.ids.length >= 2 && total > 0 && leftMinor === 0 && amounts.every((a) => a > 0);
  return { amounts, assigned: fromMinor(assignedMinor), left: fromMinor(leftMinor), ready };
}

/**
 * The "123" suggestion, only once the user has typed something themselves (never the whole total
 * into the first row): what's left goes to the rows still empty, shared equally; when every row
 * has an amount, a row other than the one just typed is adjusted.
 */
function suggestFor(s: SplitState, left: number, name: (id: string) => string, money: (n: number) => string, ok: boolean): { label: string; amounts: Record<string, string> } | null {
  if (!ok || s.mode !== "custom" || left === 0) return null;
  const has = (id: string) => Number(s.amounts[id]) > 0;
  if (!s.ids.some(has)) return null;
  const empty = s.ids.filter((id) => !has(id));
  if (empty.length) {
    if (left < 0) return null; // already over the total: nothing to share
    const shares = equalShares(left, empty.length);
    const amounts = Object.fromEntries(empty.map((id, i) => [id, String(shares[i])]));
    if (empty.length === 1) return { label: `Make ${name(empty[0])} ${money(shares[0])}`, amounts };
    const who = empty.length === 2 ? `${name(empty[0])} & ${name(empty[1])}` : `the other ${empty.length}`;
    return { label: `Share ${money(left)} between ${who}`, amounts };
  }
  const target = [...s.ids].reverse().find((id) => id !== s.lastEdited);
  if (!target) return null;
  const next = fromMinor(toMinor(Number(s.amounts[target])) + toMinor(left));
  return next > 0 ? { label: `Make ${name(target)} ${money(next)}`, amounts: { [target]: String(next) } } : null;
}

/**
 * Split one expense across several categories/ledgers: tick them, then share the total
 * equally or type each amount ("123"). Saved as one expense per category.
 */
export function SplitPanel({
  categories,
  value,
  onChange,
  total,
  currencySymbol,
  money,
  term,
  onCreate,
  stickyTop = 0,
}: {
  categories: Category[];
  value: SplitState;
  onChange: (s: SplitState) => void;
  total: number;
  currencySymbol: string;
  money: (n: number) => string;
  /** "category" / "ledger" and plural, from useTerms(). */
  term: { one: string; many: string };
  /** Opens "new category", for when there's only one to split between. */
  onCreate?: () => void;
  /** Where the split method pins while the list scrolls: just under the pinned total. */
  stickyTop?: number;
}) {
  const [search, setSearch] = useState("");
  const { amounts, left, ready } = splitResult(value, total);
  const byId = new Map(categories.map((c) => [c.id, c]));
  const chosen = value.ids.map((id) => byId.get(id)).filter((c): c is Category => !!c);
  const hasTotal = total > 0;
  const q = search.trim().toLowerCase();
  // Ticked ones always stay visible, so a search never hides what's chosen.
  const shown = q ? categories.filter((c) => value.ids.includes(c.id) || c.name.toLowerCase().includes(q) || c.code?.toLowerCase() === q) : categories;
  const showSearch = categories.length >= 2;

  const toggle = (id: string) => {
    const on = value.ids.includes(id);
    onChange({ ...value, ids: on ? value.ids.filter((x) => x !== id) : [...value.ids, id], lastEdited: value.lastEdited === id && on ? null : value.lastEdited });
  };

  const empty = value.ids.find((id) => !(Number(value.amounts[id]) > 0));
  const suggestion = suggestFor(value, left, (id) => byId.get(id)?.name ?? "", money, hasTotal && chosen.length >= 2);

  return (
    <div className="space-y-3 rounded-xl border bg-muted/20 p-3 sm:p-4">
      {/* Step 1: which categories */}
      <div>
        <p className="text-sm font-medium">
          Split between <span className="text-muted-foreground">(pick 2 or more {term.many})</span>
        </p>
        {showSearch && (
          <div className="relative mt-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${term.many}`}
              aria-label={`Search ${term.many}`}
              className="h-9 pl-9 pr-9"
            />
            {search && (
              <button type="button" onClick={() => setSearch("")} aria-label="Clear search" className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground">
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
        <div className="mt-2 flex max-h-44 py-1 flex-wrap gap-1.5 overflow-y-auto scrollbar-thin" role="group" aria-label={`${term.many} to split between`}>
          {shown.map((c) => {
            const on = value.ids.includes(c.id);
            return (
              <button
                key={c.id}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(c.id)}
                className={cn(
                  "inline-flex h-9 max-w-full items-center gap-1.5 rounded-full border bg-background pl-1.5 pr-3 text-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  on && "border-primary bg-primary/10 text-foreground hover:bg-primary/15",
                )}
              >
                {on ? (
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                    <Check className="h-3.5 w-3.5" strokeWidth={3} />
                  </span>
                ) : (
                  <CategoryIcon icon={c.icon} color={c.color} size="xs" />
                )}
                <span className="truncate">{c.name}</span>
              </button>
            );
          })}
          {q && shown.every((c) => value.ids.includes(c.id)) && <p className="py-1.5 text-sm text-muted-foreground">No {term.many} match “{search.trim()}”.</p>}
        </div>
        {categories.length < 2 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed px-3 py-2">
            <p className="text-sm text-muted-foreground">You need at least 2 {term.many} to split an expense.</p>
            {onCreate && (
              <Button type="button" size="sm" variant="outline" onClick={onCreate}>
                <Plus /> New {term.one}
              </Button>
            )}
          </div>
        )}
      </div>

      {chosen.length >= 2 && (
        <>
          {/* Step 2: how */}
          {/* Pinned under the total while a long list scrolls behind it. */}
          <div className="sticky z-10 -mx-3 bg-card sm:-mx-4" style={{ top: stickyTop }}>
          <div className="flex flex-wrap items-center justify-between gap-2 bg-muted/20 px-3 py-2 sm:px-4">
            <Segmented
              value={value.mode}
              onChange={(mode) => onChange({ ...value, mode })}
              ariaLabel="How to split"
              options={[
                { value: "equal", label: "Equal split" },
                { value: "custom", label: <span title="Enter each amount yourself">123</span> },
              ]}
            />
            <p className="text-xs text-muted-foreground">{value.mode === "equal" ? "Shared equally" : "Type each amount"}</p>
          </div>
          </div>

          {/* Step 3: the amounts */}
          <ul className="divide-y rounded-lg border bg-background">
            {chosen.map((c, i) => (
              <li key={c.id} className="flex items-center gap-2 px-3 py-2">
                <CategoryIcon icon={c.icon} color={c.color} size="xs" />
                <label htmlFor={`split-${c.id}`} className="min-w-0 flex-1 truncate text-sm">
                  {c.name}
                </label>
                <div className="w-36 shrink-0">
                  {value.mode === "equal" ? (
                    <MoneyInput id={`split-${c.id}`} currencySymbol={currencySymbol} value={hasTotal ? amounts[i].toFixed(2) : ""} placeholder="0.00" readOnly tabIndex={-1} className="tabular pl-9 bg-muted/50" />
                  ) : (
                    <MoneyInput
                      id={`split-${c.id}`}
                      currencySymbol={currencySymbol}
                      placeholder="0.00"
                      value={value.amounts[c.id] ?? ""}
                      onChange={(e) => onChange({ ...value, amounts: { ...value.amounts, [c.id]: e.target.value }, lastEdited: c.id })}
                    />
                  )}
                </div>
              </li>
            ))}
          </ul>

          {/* Status: does it add up? Pinned to the bottom so the suggestion stays in view. */}
          <div className="sticky bottom-0 z-10 -mx-3 -mb-3 rounded-b-xl bg-card sm:-mx-4 sm:-mb-4">
          <div className="rounded-b-xl border-t bg-muted/20 px-3 py-2.5 sm:px-4">
          {!hasTotal ? (
            <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <CircleAlert className="h-4 w-4 shrink-0" /> Enter the total amount above first, or scan a bill to fill it.
            </p>
          ) : ready ? (
            <p className="flex items-center gap-1.5 text-sm text-success">
              Totalled <CircleCheck className="h-4 w-4 shrink-0" aria-label="done" />
            </p>
          ) : (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className={cn("flex items-center gap-1.5 text-sm", left < 0 ? "text-destructive" : "text-warning")}>
                <CircleAlert className="h-4 w-4 shrink-0" />
                {left > 0 ? `${money(left)} left to split` : left < 0 ? `${money(-left)} more than the total` : `Add an amount for ${byId.get(empty ?? "")?.name ?? "each one"}, or untick it`}
              </p>
              {suggestion && (
                <Button type="button" size="sm" className="w-full sm:w-auto" onClick={() => onChange({ ...value, amounts: { ...value.amounts, ...suggestion.amounts } })}>
                  <Sparkles /> {suggestion.label}
                </Button>
              )}
            </div>
          )}
          </div>
          </div>
        </>
      )}
    </div>
  );
}
