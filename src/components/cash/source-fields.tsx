"use client";

import { useMemo } from "react";
import { Banknote, Landmark } from "lucide-react";
import { Input } from "@/components/ui/primitives";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCash } from "@/hooks/use-data";
import { BANK_SUGGESTIONS, CASH_KEY, distinctSources, toOption, type MoneySource, type SourceLike, type SourceOption } from "@/lib/sources";
import { cn } from "@/lib/utils";

/** The sources money has been added to (cash in hand, banks), cash first. */
export function useMoneySources() {
  const cash = useCash();
  const options = useMemo(() => distinctSources(cash.data ?? []), [cash.data]);
  /** Expenses default to cash in hand, or to the only source there is. */
  const fallback: SourceOption = options.find((o) => o.key === CASH_KEY) ?? options[0] ?? toOption(null);
  return { options, fallback, loading: cash.isLoading };
}

export function SourceIcon({ source, className }: { source: SourceLike | null | undefined; className?: string }) {
  const Icon = source?.sourceType === "BANK" ? Landmark : Banknote;
  return <Icon className={className} />;
}

const chip =
  "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * "Add money": cash in hand or a bank, with an optional bank name.
 * Nothing chosen = cash in hand.
 */
export function SourcePicker({
  value,
  onChange,
  idPrefix = "src",
}: {
  value: MoneySource;
  onChange: (v: MoneySource) => void;
  idPrefix?: string;
}) {
  const isBank = value.sourceType === "BANK";
  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Where is this money?">
        {(
          [
            { type: "CASH", label: "Cash in hand", icon: Banknote },
            { type: "BANK", label: "Bank", icon: Landmark },
          ] as const
        ).map((o) => {
          const active = value.sourceType === o.type;
          return (
            <button
              key={o.type}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(o.type === "CASH" ? { sourceType: "CASH", bankName: null } : { sourceType: "BANK", bankName: value.bankName })}
              className={cn(
                "flex h-10 items-center justify-center gap-2 rounded-lg border text-sm font-medium transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                active && "border-primary bg-primary/10 text-primary hover:bg-primary/10",
              )}
            >
              <o.icon className="h-4 w-4" /> {o.label}
            </button>
          );
        })}
      </div>
      {isBank && (
        <BankNameField
          className="animate-fade-in"
          id={`${idPrefix}-bank`}
          label={
            <>
              Bank name <span className="font-normal">(optional)</span>
            </>
          }
          value={value.bankName ?? ""}
          onChange={(bankName) => onChange({ sourceType: "BANK", bankName })}
        />
      )}
    </div>
  );
}

/** Bank name with one-tap suggestions (the user's own banks first, then common ones). */
export function BankNameField({
  id,
  label,
  value,
  onChange,
  className,
}: {
  id: string;
  label: React.ReactNode;
  value: string;
  onChange: (v: string) => void;
  className?: string;
}) {
  const { options } = useMoneySources();
  const known = options.filter((o) => o.sourceType === "BANK" && o.bankName).map((o) => o.bankName!);
  const suggestions = [...new Set([...known, ...BANK_SUGGESTIONS])].slice(0, 8);
  return (
    <div className={cn("space-y-2", className)}>
      <label htmlFor={id} className="text-xs font-medium text-muted-foreground">
        {label}
      </label>
      <Input id={id} placeholder="e.g. SBI, HDFC" maxLength={40} autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} />
      <div className="flex flex-wrap gap-1.5" aria-label="Bank suggestions">
        {suggestions.map((b) => (
          <button
            key={b}
            type="button"
            onClick={() => onChange(b)}
            className={cn(chip, value.trim().toLowerCase() === b.toLowerCase() && "border-primary bg-primary/10 text-primary")}
          >
            {b}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Expenses: which account the money came out of. Rendered only when the
 * user has added money to more than one source (or the expense being edited
 * uses a source that isn't in the list any more).
 */
export function SourceSelect({
  value,
  onChange,
  id,
  className,
  triggerClassName,
}: {
  value: MoneySource;
  onChange: (v: MoneySource) => void;
  id?: string;
  className?: string;
  triggerClassName?: string;
}) {
  const { options } = useMoneySources();
  const current = toOption(value);
  const list = options.some((o) => o.key === current.key) ? options : [...options, current];
  return (
    <div className={className}>
      <Select
        value={current.key}
        onValueChange={(k) => {
          const o = list.find((x) => x.key === k);
          if (o) onChange({ sourceType: o.sourceType, bankName: o.bankName });
        }}
      >
        <SelectTrigger id={id} aria-label="Paid from" className={triggerClassName}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {list.map((o) => (
            <SelectItem key={o.key} value={o.key}>
              <span className="flex items-center gap-2">
                <SourceIcon source={o} className="h-4 w-4 text-muted-foreground" />
                {o.label}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** True when a "Paid from" choice is worth showing. */
export function useShowSourceSelect(current?: SourceLike | null) {
  const { options } = useMoneySources();
  if (options.length > 1) return true;
  // Editing an expense paid from a source that's no longer the only one.
  return !!current && options.length === 1 && toOption(current).key !== options[0].key;
}
