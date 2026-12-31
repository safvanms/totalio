import * as React from "react";
import { Animated, Pressable, TextInput, View, type TextInputProps } from "react-native";
import { router, usePathname } from "expo-router";
import { Banknote, CalendarSearch, ChevronLeft, ChevronRight, History, Landmark, LayoutList } from "lucide-react-native";
import { Button, Icon, Input, Select, Text } from "~/components/ui";
import { CategoryIcon } from "~/components/shared/common";
import { DateField } from "~/components/shared/date-field";
import { useCash, useExpensePoints } from "~/hooks/use-data";
import { useFormat } from "~/hooks/use-settings";
import { useTerms } from "~/hooks/use-terms";
import { cn, pluralize } from "~/lib/utils";
import { retentionCutoffKey, todayKey } from "@/lib/dates";
import { CASH_KEY, distinctSources, toOption, type MoneySource, type SourceLike, type SourceOption } from "@/lib/sources";
import type { RangeState } from "~/stores/ui-store";
import type { Category, DateRange } from "@/lib/types";

/* Small pieces the expense screens and dialogs share (the website's pickers, source-fields, MoneyInput, pagination…). */

export function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = React.useState(value);
  React.useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Amount field with the currency symbol inside, like the website's MoneyInput. */
export const MoneyInput = React.forwardRef<React.ComponentRef<typeof TextInput>, TextInputProps & { currencySymbol: string; invalid?: boolean; className?: string }>(
  ({ currencySymbol, className, ...props }, ref) => (
    <View className="relative justify-center">
      <Text className="absolute left-3 z-10 text-sm text-muted-foreground" pointerEvents="none">
        {currencySymbol}
      </Text>
      <Input ref={ref} keyboardType="decimal-pad" inputMode="decimal" placeholder="0.00" className={cn("pl-9", className)} {...props} />
    </View>
  ),
);
MoneyInput.displayName = "MoneyInput";

/** Typed amounts: digits and one decimal point (a comma counts as the point). */
export const cleanAmount = (t: string) => {
  const s = t.replace(",", ".").replace(/[^\d.]/g, "");
  const [whole, ...rest] = s.split(".");
  return rest.length ? `${whole}.${rest.join("").slice(0, 2)}` : whole;
};

/** The expense date picker, the same everywhere an expense is added: only dates that can be saved. */
export function ExpenseDateInput({ value, onChange, invalid, className, chevron }: { value: string; onChange: (v: string) => void; invalid?: boolean; className?: string; chevron?: boolean }) {
  return <DateField value={value} onChange={(v) => v && onChange(v)} min={retentionCutoffKey()} max={todayKey()} invalid={invalid} className={className} chevron={chevron} />;
}

/** A text input with an icon at the start (e.g. the tag on an expense name). */
export const IconInput = React.forwardRef<React.ComponentRef<typeof TextInput>, TextInputProps & { icon: React.ComponentProps<typeof Icon>["as"]; invalid?: boolean; className?: string }>(
  ({ icon, className, ...props }, ref) => (
    <View className="relative justify-center">
      <View className="absolute left-3 z-10" pointerEvents="none">
        <Icon as={icon} size={16} className="text-primary" />
      </View>
      <Input ref={ref} className={cn("pl-9", className)} {...props} />
    </View>
  ),
);
IconInput.displayName = "IconInput";

/** The website's CategorySelect: icon, code and name, searchable when long. */
export function CategorySelect({ categories, value, onChange, invalid, placeholder, className }: { categories: Category[]; value: string | null; onChange: (id: string) => void; invalid?: boolean; placeholder?: string; className?: string }) {
  const t = useTerms();
  return (
    <Select<string>
      title={`Choose a ${t.category}`}
      placeholder={placeholder ?? `Choose a ${t.category}`}
      value={value}
      onChange={onChange}
      invalid={invalid}
      className={className}
      grid
      options={categories.map((c) => ({
        value: c.id,
        label: c.name,
        description: c.code,
        left: <CategoryIcon icon={c.icon} color={c.color} size="xs" />,
        tile: <CategoryIcon icon={c.icon} color={c.color} size="lg" className="rounded-full" />,
      }))}
      renderValue={(o) => (
        <>
          {o.left}
          <Text numberOfLines={1} className="shrink text-base font-medium">
            {o.label}
          </Text>
          {o.description ? <Text className="text-xs font-medium text-muted-foreground">{o.description}</Text> : null}
        </>
      )}
    />
  );
}

/* Money sources ("Paid from") ------------------------------------------------ */

/** The sources money has been added to (cash in hand, banks), cash first. */
export function useMoneySources() {
  const cash = useCash();
  const options = React.useMemo(() => distinctSources(cash.data ?? []), [cash.data]);
  const fallback: SourceOption = options.find((o) => o.key === CASH_KEY) ?? options[0] ?? toOption(null);
  return { options, fallback, loading: cash.isLoading };
}

export function SourceIcon({ source, className, size = 16 }: { source: SourceLike | null | undefined; className?: string; size?: number }) {
  return <Icon as={source?.sourceType === "BANK" ? Landmark : Banknote} size={size} className={className} />;
}

/** Expenses: which account the money came out of. */
export function SourceSelect({ value, onChange, className }: { value: MoneySource; onChange: (v: MoneySource) => void; className?: string }) {
  const { options } = useMoneySources();
  const current = toOption(value);
  const list = options.some((o) => o.key === current.key) ? options : [...options, current];
  return (
    <Select<string>
      title="Paid from"
      value={current.key}
      className={className}
      onChange={(k) => {
        const o = list.find((x) => x.key === k);
        if (o) onChange({ sourceType: o.sourceType, bankName: o.bankName });
      }}
      options={list.map((o) => ({ value: o.key, label: o.label, left: <SourceIcon source={o} className="text-muted-foreground" /> }))}
    />
  );
}

/** True when a "Paid from" choice is worth showing. */
export function useShowSourceSelect(current?: SourceLike | null) {
  const { options } = useMoneySources();
  if (options.length > 1) return true;
  return !!current && options.length === 1 && toOption(current).key !== options[0].key;
}

/* Navigation ----------------------------------------------------------------- */

const TABS = [
  { href: "/expenses", label: "By category", business: "By ledger", icon: LayoutList },
  { href: "/expenses/history", label: "History", icon: History },
] as const;

/** "By category | History" tabs, full width like the website on phones. */
export function ExpensesNav({ className }: { className?: string }) {
  const pathname = usePathname();
  const t = useTerms();
  return (
    <View accessibilityRole="tablist" className={cn("h-10 w-full flex-row items-center gap-0.5 rounded-lg bg-muted p-1", className)}>
      {TABS.map((tab) => {
        const label = t.business && "business" in tab ? tab.business : tab.label;
        const active = pathname === tab.href;
        return (
          <Pressable
            key={tab.href}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => {
              // Both live inside the Expenses tab: swap in place, like a segmented control.
              if (!active) router.replace(tab.href);
            }}
            className={cn("h-full flex-1 flex-row items-center justify-center gap-1.5 rounded-md px-3", active ? "bg-card shadow-sm" : "shadow-none")}
          >
            <Icon as={tab.icon} size={14} className={active ? "text-foreground" : "text-muted-foreground"} />
            <Text className={cn("text-[14px] font-medium", active ? "text-foreground" : "text-muted-foreground")}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Previous / next pages, with the page size picker where offered (the website's Pagination on phones). */
export function Pagination({ page, pageCount, pageSize, total, onPage, onPageSize }: { page: number; pageCount: number; pageSize: number; total: number; onPage: (p: number) => void; onPageSize?: (n: number) => void }) {
  const from = total ? (page - 1) * pageSize + 1 : 0;
  const to = Math.min(total, page * pageSize);
  return (
    <View className="flex-row flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3">
      <Text className="text-xs text-muted-foreground">
        {from.toLocaleString()}–{to.toLocaleString()} of {total.toLocaleString()}
      </Text>
      <View className="flex-row items-center gap-2">
        {onPageSize ? (
          <Select<string>
            title="Rows per page"
            value={String(pageSize)}
            onChange={(v) => onPageSize(Number(v))}
            className="h-9 w-[84px]"
            options={["10", "20", "50", "100"].map((v) => ({ value: v, label: `${v} / page` }))}
            renderValue={(o) => <Text className="text-sm">{o.value}</Text>}
          />
        ) : null}
        <Button variant="outline" size="icon-sm" icon={ChevronLeft} accessibilityLabel="Previous page" disabled={page <= 1} onPress={() => onPage(page - 1)} />
        <Text className="tabular-nums min-w-[52px] text-center text-sm">
          {page} / {Math.max(1, pageCount)}
        </Text>
        <Button variant="outline" size="icon-sm" icon={ChevronRight} accessibilityLabel="Next page" disabled={page >= pageCount} onPress={() => onPage(page + 1)} />
      </View>
    </View>
  );
}

/** Three pulsing dots while a new total loads (the website's LoadingDots). */
export function LoadingDots({ className }: { className?: string }) {
  const v = React.useRef(new Animated.Value(0.3)).current;
  React.useEffect(() => {
    const loop = Animated.loop(Animated.sequence([Animated.timing(v, { toValue: 1, duration: 450, useNativeDriver: true }), Animated.timing(v, { toValue: 0.3, duration: 450, useNativeDriver: true })]));
    loop.start();
    return () => loop.stop();
  }, [v]);
  return (
    <Animated.View accessibilityLabel="Loading" style={{ opacity: v }} className={cn("flex-row items-center gap-1 py-1", className)}>
      {[0, 1, 2].map((i) => (
        <View key={i} className="h-1.5 w-1.5 rounded-full bg-muted-foreground" />
      ))}
    </Animated.View>
  );
}

export function FormAlert({ message, className }: { message?: string | null; className?: string }) {
  if (!message) return null;
  return (
    <View accessibilityRole="alert" className={cn("rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2", className)}>
      <Text className="text-sm text-destructive">{message}</Text>
    </View>
  );
}

/* "Expenses outside this period" --------------------------------------------- */

/** Expenses kept by the app (last 13 months) that fall outside the selected period. */
function useEntriesOutside(range: DateRange) {
  const all = useExpensePoints({ from: retentionCutoffKey(), to: todayKey() });
  return React.useMemo(() => {
    const outside = (all.data ?? []).filter((p) => (range.from && p.expenseDate < range.from) || (range.to && p.expenseDate > range.to));
    if (!outside.length) return null;
    const dates = outside.map((p) => p.expenseDate).sort();
    return { count: outside.length, earliest: dates[0], latest: dates[dates.length - 1] };
  }, [all.data, range.from, range.to]);
}

/** "15 expenses are outside this period (2 Nov – 30 Nov). [Show them]" */
export function EarlierEntriesHint({ range, onShow, className }: { range: DateRange; onShow: (r: RangeState) => void; className?: string }) {
  const found = useEntriesOutside(range);
  const { date } = useFormat();
  if (!found) return null;
  const today = todayKey();
  const span = found.earliest === found.latest ? date(found.earliest) : `${date(found.earliest)} – ${date(found.latest)}`;
  return (
    <View accessibilityRole="summary" className={cn("items-center gap-3 rounded-xl border border-primary/25 bg-primary/[0.06] px-4 py-3", className)}>
      <Icon as={CalendarSearch} size={20} className="text-primary" />
      <Text className="text-center text-sm">
        <Text className="text-sm font-medium">
          {pluralize(found.count, "expense")} {found.count === 1 ? "is" : "are"} outside this period
        </Text>{" "}
        <Text className="text-sm text-muted-foreground">({span}).</Text>
      </Text>
      <Button
        size="sm"
        onPress={() =>
          onShow({
            preset: "custom",
            from: found.earliest < (range.from ?? today) ? found.earliest : range.from,
            to: found.latest > (range.to ?? today) ? found.latest : (range.to ?? today),
          })
        }
      >
        Show them
      </Button>
    </View>
  );
}
