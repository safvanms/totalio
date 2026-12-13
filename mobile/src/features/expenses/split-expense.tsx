import * as React from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Check, CircleAlert, CircleCheck, Plus, Search, Sparkles, X } from "lucide-react-native";
import { Button, Icon, Input, Segmented, Text } from "~/components/ui";
import { CategoryIcon } from "~/components/shared/common";
import { cn } from "~/lib/utils";
import { fromMinor, toMinor } from "@/lib/money";
import type { Category } from "@/lib/types";
import { cleanAmount, MoneyInput } from "./parts";

/* The website's split-expense.tsx: one amount shared between several categories. */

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

/** The "123" suggestion, only once the user has typed something themselves. */
function suggestFor(s: SplitState, left: number, name: (id: string) => string, money: (n: number) => string, ok: boolean): { label: string; amounts: Record<string, string> } | null {
  if (!ok || s.mode !== "custom" || left === 0) return null;
  const has = (id: string) => Number(s.amounts[id]) > 0;
  if (!s.ids.some(has)) return null;
  const empty = s.ids.filter((id) => !has(id));
  if (empty.length) {
    if (left < 0) return null;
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

export function SplitPanel({
  categories,
  value,
  onChange,
  total,
  currencySymbol,
  money,
  term,
  onCreate,
}: {
  categories: Category[];
  value: SplitState;
  onChange: (s: SplitState) => void;
  total: number;
  currencySymbol: string;
  money: (n: number) => string;
  term: { one: string; many: string };
  onCreate?: () => void;
}) {
  const [search, setSearch] = React.useState("");
  const { amounts, left, ready } = splitResult(value, total);
  const byId = new Map(categories.map((c) => [c.id, c]));
  const chosen = value.ids.map((id) => byId.get(id)).filter((c): c is Category => !!c);
  const hasTotal = total > 0;
  const q = search.trim().toLowerCase();
  const shown = q ? categories.filter((c) => value.ids.includes(c.id) || c.name.toLowerCase().includes(q) || c.code?.toLowerCase() === q) : categories;
  const showSearch = categories.length >= 2;

  const toggle = (id: string) => {
    const on = value.ids.includes(id);
    onChange({ ...value, ids: on ? value.ids.filter((x) => x !== id) : [...value.ids, id], lastEdited: value.lastEdited === id && on ? null : value.lastEdited });
  };

  const empty = value.ids.find((id) => !(Number(value.amounts[id]) > 0));
  const suggestion = suggestFor(value, left, (id) => byId.get(id)?.name ?? "", money, hasTotal && chosen.length >= 2);

  return (
    <View className="gap-3 rounded-xl border border-border bg-muted/20 p-3">
      <View>
        <Text className="text-sm font-medium">
          Split between <Text className="text-sm text-muted-foreground">(pick 2 or more {term.many})</Text>
        </Text>
        {showSearch && (
          <View className="relative mt-2 justify-center">
            <View className="absolute left-3 z-10" pointerEvents="none">
              <Icon as={Search} size={16} className="text-muted-foreground" />
            </View>
            <Input value={search} onChangeText={setSearch} placeholder={`Search ${term.many}`} accessibilityLabel={`Search ${term.many}`} className="h-10 pl-9 pr-9" returnKeyType="search" />
            {search ? (
              <Pressable onPress={() => setSearch("")} accessibilityLabel="Clear search" hitSlop={8} className="absolute right-2 h-6 w-6 items-center justify-center rounded-full">
                <Icon as={X} size={14} className="text-muted-foreground" />
              </Pressable>
            ) : null}
          </View>
        )}
        <ScrollView nestedScrollEnabled className="mt-2 max-h-44" contentContainerClassName="flex-row flex-wrap gap-1.5 py-1" keyboardShouldPersistTaps="handled">
          {shown.map((c) => {
            const on = value.ids.includes(c.id);
            return (
              <Pressable
                key={c.id}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                onPress={() => toggle(c.id)}
                className={cn("h-9 max-w-full flex-row items-center gap-1.5 rounded-full border border-border bg-background pl-1.5 pr-3", on && "border-primary bg-primary/10")}
              >
                {on ? (
                  <View className="h-6 w-6 items-center justify-center rounded-full bg-primary">
                    <Icon as={Check} size={14} strokeWidth={3} className="text-primary-foreground" />
                  </View>
                ) : (
                  <CategoryIcon icon={c.icon} color={c.color} size="xs" />
                )}
                <Text numberOfLines={1} className="shrink text-sm">
                  {c.name}
                </Text>
              </Pressable>
            );
          })}
          {q && shown.every((c) => value.ids.includes(c.id)) ? (
            <Text className="py-1.5 text-sm text-muted-foreground">
              No {term.many} match “{search.trim()}”.
            </Text>
          ) : null}
        </ScrollView>
        {categories.length < 2 && (
          <View className="mt-3 gap-2 rounded-lg border border-dashed border-border px-3 py-2">
            <Text className="text-sm text-muted-foreground">You need at least 2 {term.many} to split an expense.</Text>
            {onCreate && (
              <Button size="sm" variant="outline" icon={Plus} className="self-start" onPress={onCreate}>
                {`New ${term.one}`}
              </Button>
            )}
          </View>
        )}
      </View>

      {chosen.length >= 2 && (
        <>
          <View className="flex-row flex-wrap items-center justify-between gap-2">
            <Segmented<SplitMode>
              value={value.mode}
              onChange={(mode) => onChange({ ...value, mode })}
              size="sm"
              options={[
                { value: "equal", label: "Equal split" },
                { value: "custom", label: "123" },
              ]}
            />
            <Text className="text-xs text-muted-foreground">{value.mode === "equal" ? "Shared equally" : "Type each amount"}</Text>
          </View>

          <View className="overflow-hidden rounded-lg border border-border bg-background">
            {chosen.map((c, i) => (
              <View key={c.id} className={cn("flex-row items-center gap-2 px-3 py-2", i > 0 && "border-t border-border")}>
                <CategoryIcon icon={c.icon} color={c.color} size="xs" />
                <Text numberOfLines={1} className="min-w-0 flex-1 text-sm">
                  {c.name}
                </Text>
                <View className="w-36">
                  {value.mode === "equal" ? (
                    <MoneyInput currencySymbol={currencySymbol} value={hasTotal ? amounts[i].toFixed(2) : ""} editable={false} className="bg-muted/50 opacity-100" accessibilityLabel={`${c.name} amount`} />
                  ) : (
                    <MoneyInput
                      currencySymbol={currencySymbol}
                      accessibilityLabel={`${c.name} amount`}
                      value={value.amounts[c.id] ?? ""}
                      onChangeText={(t) => onChange({ ...value, amounts: { ...value.amounts, [c.id]: cleanAmount(t) }, lastEdited: c.id })}
                    />
                  )}
                </View>
              </View>
            ))}
          </View>

          <View className="rounded-lg border border-border bg-muted/20 px-3 py-2.5">
            {!hasTotal ? (
              <View className="flex-row items-center gap-1.5">
                <Icon as={CircleAlert} size={16} className="text-muted-foreground" />
                <Text className="flex-1 text-sm text-muted-foreground">Enter the total amount above first, or scan a bill to fill it.</Text>
              </View>
            ) : ready ? (
              <View className="flex-row items-center gap-1.5">
                <Text className="text-sm text-success">Totalled</Text>
                <Icon as={CircleCheck} size={16} className="text-success" accessibilityLabel="done" />
              </View>
            ) : (
              <View className="gap-2">
                <View className="flex-row items-center gap-1.5">
                  <Icon as={CircleAlert} size={16} className={left < 0 ? "text-destructive" : "text-warning"} />
                  <Text className={cn("flex-1 text-sm", left < 0 ? "text-destructive" : "text-warning")}>
                    {left > 0 ? `${money(left)} left to split` : left < 0 ? `${money(-left)} more than the total` : `Add an amount for ${byId.get(empty ?? "")?.name ?? "each one"}, or untick it`}
                  </Text>
                </View>
                {suggestion && (
                  <Button size="sm" icon={Sparkles} className="w-full" onPress={() => onChange({ ...value, amounts: { ...value.amounts, ...suggestion.amounts } })}>
                    {suggestion.label}
                  </Button>
                )}
              </View>
            )}
          </View>
        </>
      )}
    </View>
  );
}
