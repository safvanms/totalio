import * as React from "react";
import { Pressable, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { AlarmClock, CalendarClock, CheckCircle2, MoreHorizontal, Pencil, Plus, ReceiptText, RotateCcw, Trash2, Undo2, X, type LucideIcon } from "lucide-react-native";
import { Badge, Button, Card, CardDescription, CardTitle, Dialog, Field, Icon, Input, Select, Skeleton, Text, Textarea, confirm, toast } from "~/components/ui";
import { useCategories, useDeleteEmi, useEmis, usePayEmi, useSaveEmi, useUnpayEmi } from "~/hooks/use-data";
import { useFormat } from "~/hooks/use-settings";
import { useTerms } from "~/hooks/use-terms";
import { useZodForm } from "~/hooks/use-form";
import { errorMessage } from "~/lib/api";
import { kv, KEYS } from "~/lib/storage";
import { cn, pluralize } from "~/lib/utils";
import { ActionSheet, FormAlert, Meter, MoneyInput, cleanAmount, useOpenSession } from "~/features/cash/kit";
import { SourceSelect } from "~/features/cash/source-fields";
import { useMoneySources } from "~/features/cash/source-style";
import { CategorySelect, ExpenseDateInput } from "~/features/expenses/parts";
import { todayKey } from "@/lib/dates";
import { addMonths, monthLabel, monthOf } from "@/lib/budget";
import { dueDateOf, dueReminders, emiSummary, endMonthFor, endMonthForRemaining, firstMonthFor, type EmiSummary, type Instalment } from "@/lib/emi";
import { emiInputSchema, type EmiInput } from "@/lib/validation";
import type { MoneySource } from "@/lib/sources";
import type { Emi, EmiKind } from "@/lib/types";

/*
 * EMIs & monthly bills (every plan), as on the website (src/components/emis/emi-ui.tsx):
 * the reminder cards on the dashboard, the Budgets screen section, and the
 * add / edit and "Paid" sheets. Phone notifications: emi-notifications.ts.
 */

const KIND: Record<EmiKind, { label: string; one: string; icon: LucideIcon }> = {
  EMI: { label: "EMI", one: "EMI", icon: CalendarClock },
  BILL: { label: "Monthly bill", one: "bill", icon: ReceiptText },
};

const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;

/** "Due in 3 days", "Due today", "Overdue by 2 days" */
export function dueText(i: Pick<Instalment, "daysLeft">) {
  if (i.daysLeft === 0) return "Due today";
  if (i.daysLeft === 1) return "Due tomorrow";
  if (i.daysLeft > 1) return `Due in ${i.daysLeft} days`;
  return `Overdue by ${pluralize(-i.daysLeft, "day")}`;
}

type PayTarget = { emi: Emi; month: string };

/* "✕" on a reminder hides it until tomorrow -------------------------------- */

const DISMISS_KEY = `${KEYS.prefs}.emi-dismissed`;

function useDismissed() {
  const [map, setMap] = React.useState<Record<string, string>>(() => kv.getJSON<Record<string, string>>(DISMISS_KEY, {}));
  const today = todayKey();
  const isHidden = (emiId: string, month: string) => map[`${emiId}:${month}`] === today;
  const hide = (emiId: string, month: string) => {
    // Only today's dismissals are worth keeping.
    const next = Object.fromEntries(Object.entries(kv.getJSON<Record<string, string>>(DISMISS_KEY, {})).filter(([, d]) => d === today));
    next[`${emiId}:${month}`] = today;
    kv.setJSON(DISMISS_KEY, next);
    setMap(next);
  };
  return { isHidden, hide };
}

/* Dashboard: reminder cards ------------------------------------------------- */

/** One card per EMI or bill whose reminder period has started (overdue first). ✕ hides it until tomorrow. */
export function EmiReminders({ className }: { className?: string }) {
  const { data } = useEmis();
  const { money, date } = useFormat();
  const [paying, setPaying] = React.useState<PayTarget | null>(null);
  const { isHidden, hide } = useDismissed();
  const today = todayKey();
  const all = React.useMemo(() => dueReminders(data ?? [], today), [data, today]);
  const list = all.filter((r) => !isHidden(r.emi.id, r.item.month));
  if (!list.length && !paying) return null;
  return (
    <View accessibilityLabel="EMI and bill reminders" className={cn("gap-2.5", className)}>
      {list.map(({ emi, item }) => {
        const overdue = item.state === "overdue";
        return (
          <View
            key={`${emi.id}:${item.month}`}
            accessibilityRole="alert"
            className={cn("flex-row items-center gap-3 rounded-2xl border p-3", overdue ? "border-destructive/30 bg-destructive/5" : "border-amber-500/30 bg-amber-500/10")}
          >
            <View className={cn("h-11 w-11 items-center justify-center rounded-xl", overdue ? "bg-destructive/10" : "bg-amber-500/15")}>
              <Icon as={AlarmClock} size={20} className={overdue ? "text-destructive" : "text-amber-600 dark:text-amber-400"} />
            </View>
            <View className="min-w-0 flex-1">
              <Text numberOfLines={1} className="font-semibold leading-tight">
                {emi.name} <Text className="font-normal text-muted-foreground">· {KIND[emi.kind].one}</Text>
              </Text>
              <Text className="mt-0.5 text-sm">
                <Text className="text-sm font-semibold">{money(emi.amount)}</Text>
                <Text className={cn("text-sm font-medium", overdue ? "text-destructive" : "text-amber-700 dark:text-amber-400")}> · {dueText(item)}</Text>
                <Text className="text-sm text-muted-foreground"> ({date(item.dueDate)})</Text>
              </Text>
            </View>
            <Button size="sm" icon={CheckCircle2} className="rounded-full px-3.5" onPress={() => setPaying({ emi, month: item.month })}>
              Paid
            </Button>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Hide the ${emi.name} reminder until tomorrow`}
              hitSlop={8}
              onPress={() => hide(emi.id, item.month)}
              className="-mr-1 h-9 w-9 items-center justify-center rounded-lg active:bg-accent"
            >
              <Icon as={X} size={18} className="text-muted-foreground" />
            </Pressable>
          </View>
        );
      })}
      <PayDialog target={paying} onClose={() => setPaying(null)} />
    </View>
  );
}

/* Budgets screen: EMIs & bills ---------------------------------------------------- */

const toInput = (e: Emi): EmiInput => ({
  kind: e.kind,
  name: e.name,
  amount: e.amount,
  startMonth: e.startMonth,
  endMonth: e.endMonth,
  dueDay: e.dueDay,
  remindDays: e.remindDays,
  categoryId: e.categoryId,
  sourceType: e.sourceType,
  bankName: e.bankName,
  note: e.note,
  closed: !!e.closedAt,
});

export function EmiSection({ className }: { className?: string }) {
  const { data, isLoading, error } = useEmis();
  const { money } = useFormat();
  const today = todayKey();
  const [editing, setEditing] = React.useState<{ open: boolean; emi: Emi | null }>({ open: false, emi: null });
  const [paying, setPaying] = React.useState<PayTarget | null>(null);
  const [menu, setMenu] = React.useState<{ emi: Emi; s: EmiSummary } | null>(null);
  const [showDone, setShowDone] = React.useState(false);
  const save = useSaveEmi();
  const del = useDeleteEmi();
  const unpay = useUnpayEmi();

  // Arriving from a reminder notification (/budgets?emi=<id>&month=YYYY-MM): open its "Paid" sheet once.
  const params = useLocalSearchParams<{ emi?: string; month?: string }>();
  const linkKey = params.emi && params.month ? `${params.emi}:${params.month}` : null;
  const [handled, setHandled] = React.useState<string | null>(null);
  if (linkKey && data && handled !== linkKey) {
    setHandled(linkKey);
    const e = data.find((x) => x.id === params.emi);
    if (e && !e.payments.some((p) => p.month === params.month)) setPaying({ emi: e, month: params.month! });
  }
  React.useEffect(() => {
    if (linkKey && handled === linkKey) router.setParams({ emi: undefined, month: undefined });
  }, [linkKey, handled]);

  const rows = React.useMemo(() => (data ?? []).map((emi) => ({ emi, s: emiSummary(emi, today) })), [data, today]);
  const active = rows.filter((r) => !r.s.completed).sort((a, b) => (a.s.current?.dueDate ?? "9").localeCompare(b.s.current?.dueDate ?? "9"));
  const done = rows.filter((r) => r.s.completed);
  const month = monthOf(today);
  const dueThisMonth = active.filter((r) => r.s.thisMonth).reduce((s, r) => s + r.emi.amount, 0);
  const paidThisMonth = rows.filter((r) => r.s.thisMonth?.state === "paid").reduce((s, r) => s + r.emi.amount, 0);

  const toggleClosed = async (emi: Emi) => {
    try {
      await save.mutateAsync({ ...toInput(emi), closed: !emi.closedAt, id: emi.id });
      toast.success(emi.closedAt ? `${emi.name} is active again` : `${emi.name} marked as finished`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const remove = async (emi: Emi) => {
    const ok = await confirm({
      title: `Delete ${emi.name}?`,
      message: "It stops showing and reminding. Expenses already recorded for it stay in your expenses.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    await del.mutateAsync(emi.id);
    toast.success("Deleted");
  };

  const undo = async (emi: Emi, m: string) => {
    const linked = emi.payments.find((p) => p.month === m)?.expenseId;
    const ok = await confirm({
      title: `Undo the ${monthLabel(m, true)} payment?`,
      message: linked ? `It will show as unpaid again, and the expense added for it (${money(emi.amount)}) is removed.` : "It will show as unpaid again.",
      confirmLabel: "Undo payment",
    });
    if (!ok) return;
    try {
      await unpay.mutateAsync({ emi, month: m, removeExpense: true });
      toast.success("Payment undone");
    } catch {
      /* the hook shows the error */
    }
  };

  const lastPaid = (emi: Emi) => [...emi.payments].sort((a, b) => b.month.localeCompare(a.month))[0];

  return (
    <Card className={cn("overflow-hidden", className)}>
      <View className="gap-3 border-b border-border p-4">
        <View className="flex-row items-center gap-3">
          <View className="h-10 w-10 items-center justify-center rounded-xl bg-primary/10">
            <Icon as={CalendarClock} size={20} className="text-primary" />
          </View>
          <View className="min-w-0 flex-1">
            <CardTitle>EMIs &amp; bills</CardTitle>
            <CardDescription className="mt-0.5">Fixed monthly payments. We remind you before each due date.</CardDescription>
          </View>
        </View>
        <Button icon={Plus} onPress={() => setEditing({ open: true, emi: null })}>
          Add EMI or bill
        </Button>
      </View>

      {error ? (
        <Text className="px-4 py-6 text-sm text-destructive">{errorMessage(error)}</Text>
      ) : isLoading ? (
        <View className="gap-2 p-4">
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </View>
      ) : !rows.length ? (
        <View className="items-center gap-2 px-6 py-8">
          <Icon as={CalendarClock} size={36} className="text-muted-foreground/60" />
          <Text className="font-medium">No EMIs or bills yet</Text>
          <Text className="text-center text-sm text-muted-foreground">
            Add a loan EMI, rent, insurance or any fixed monthly payment. It shows here every month and reminds you before the due date.
          </Text>
        </View>
      ) : (
        <>
          {active.length > 0 && (
            <View className="flex-row gap-3 px-4 pt-4">
              <View className="min-w-0 flex-1 rounded-xl bg-muted/50 px-3 py-2.5">
                <Text className="text-xs text-muted-foreground">Due in {monthLabel(month)}</Text>
                <Text numberOfLines={1} adjustsFontSizeToFit className="text-lg font-semibold">
                  {money(dueThisMonth)}
                </Text>
              </View>
              <View className="min-w-0 flex-1 rounded-xl bg-success/10 px-3 py-2.5">
                <Text className="text-xs text-muted-foreground">Paid so far</Text>
                <Text numberOfLines={1} adjustsFontSizeToFit className="text-lg font-semibold text-success">
                  {money(paidThisMonth)}
                </Text>
              </View>
            </View>
          )}
          <View className="gap-2.5 p-4">
            {active.map(({ emi, s }) => (
              <EmiRow key={emi.id} emi={emi} s={s} onPay={(m) => setPaying({ emi, month: m })} onMenu={() => setMenu({ emi, s })} />
            ))}
            {!active.length && <Text className="py-4 text-center text-sm text-muted-foreground">All finished. Add a new EMI or bill when you have one.</Text>}
          </View>
          {done.length > 0 && (
            <View className="border-t border-border px-4 pb-4">
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: showDone }} onPress={() => setShowDone((v) => !v)} className="py-3">
                <Text className="text-sm font-medium text-muted-foreground">
                  {showDone ? "Hide" : "Show"} finished ({done.length})
                </Text>
              </Pressable>
              {showDone && (
                <View className="gap-2.5">
                  {done.map(({ emi, s }) => (
                    <EmiRow key={emi.id} emi={emi} s={s} onPay={() => {}} onMenu={() => setMenu({ emi, s })} />
                  ))}
                </View>
              )}
            </View>
          )}
        </>
      )}

      <ActionSheet
        open={!!menu}
        onOpenChange={(o) => !o && setMenu(null)}
        title={menu?.emi.name}
        actions={
          menu
            ? [
                { label: `Edit${menu.emi.kind === "EMI" ? " (months left, amount…)" : ""}`, icon: Pencil, onPress: () => setEditing({ open: true, emi: menu.emi }) },
                ...(lastPaid(menu.emi) ? [{ label: `Undo ${monthLabel(lastPaid(menu.emi).month, true)} payment`, icon: Undo2, onPress: () => undo(menu.emi, lastPaid(menu.emi).month) }] : []),
                menu.emi.closedAt
                  ? { label: "Reopen", icon: RotateCcw, onPress: () => toggleClosed(menu.emi) }
                  : { label: menu.emi.kind === "EMI" ? "Finished early (close it)" : "Stop this bill", icon: CheckCircle2, onPress: () => toggleClosed(menu.emi) },
                { label: "Delete", icon: Trash2, destructive: true, onPress: () => remove(menu.emi) },
              ]
            : []
        }
      />
      <EmiDialog open={editing.open} emi={editing.emi} onClose={() => setEditing((e) => ({ ...e, open: false }))} />
      <PayDialog target={paying} onClose={() => setPaying(null)} />
    </Card>
  );
}

function EmiRow({ emi, s, onPay, onMenu }: { emi: Emi; s: EmiSummary; onPay: (month: string) => void; onMenu: () => void }) {
  const { money, date } = useFormat();
  const K = KIND[emi.kind];
  const cur = s.current;
  const pct = s.totalCount ? (s.paidCount / s.totalCount) * 100 : 0;
  const chip = s.completed ? (
    <Badge variant="success">{s.closed ? "Finished" : "Completed"}</Badge>
  ) : cur?.state === "overdue" ? (
    <Badge variant="destructive">{dueText(cur)}</Badge>
  ) : cur && (cur.state === "today" || cur.state === "reminder") ? (
    <Badge variant="warning">{dueText(cur)}</Badge>
  ) : s.thisMonth?.state === "paid" ? (
    <Badge variant="success">{`Paid for ${monthLabel(s.thisMonth.month)}`}</Badge>
  ) : null;

  return (
    <View className={cn("rounded-2xl border border-border bg-card p-3", s.completed && "opacity-75")}>
      <View className="flex-row items-start gap-3">
        <View className="h-11 w-11 items-center justify-center rounded-xl bg-primary/10">
          <Icon as={K.icon} size={20} className="text-primary" />
        </View>
        <View className="min-w-0 flex-1">
          <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
            <Text numberOfLines={1} className="shrink font-semibold">
              {emi.name}
            </Text>
            <Text className="text-xs text-muted-foreground">{K.label}</Text>
            {chip}
          </View>
          <Text className="mt-0.5 text-sm text-muted-foreground">
            <Text className="text-sm font-semibold text-foreground">{money(emi.amount)}</Text> a month · due on the {ordinal(emi.dueDay)}
            {cur && !s.completed && cur.state === "later" ? ` · next ${date(cur.dueDate)}` : ""}
          </Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={`Actions for ${emi.name}`} hitSlop={8} onPress={onMenu} className="-mr-1 h-9 w-9 items-center justify-center rounded-lg active:bg-accent">
          <Icon as={MoreHorizontal} size={18} className="text-muted-foreground" />
        </Pressable>
      </View>

      {emi.kind === "EMI" && s.totalCount !== null && (
        <View className="mt-3">
          <Meter pct={pct} fillClassName="bg-primary" label={`${emi.name}: instalments paid`} />
          <View className="mt-1.5 flex-row flex-wrap justify-between gap-x-3">
            <Text className="text-xs text-muted-foreground">
              {s.paidCount} of {s.totalCount} paid
              {s.lastMonth ? ` · last EMI ${monthLabel(s.lastMonth, true)}` : ""}
            </Text>
            {!s.completed && (
              <Text className="text-xs text-muted-foreground">
                <Text className="text-xs font-medium text-foreground">{money(s.leftAmount ?? 0)}</Text> left ({pluralize(s.remaining ?? 0, "month")})
              </Text>
            )}
          </View>
        </View>
      )}

      {cur && !s.completed && cur.state !== "later" && (
        <Button icon={CheckCircle2} className="mt-3 rounded-full" onPress={() => onPay(cur.month)}>
          {`Mark ${monthLabel(cur.month)} as paid`}
        </Button>
      )}
    </View>
  );
}

/* Add / edit -------------------------------------------------------------------- */

const REMIND = [1, 3, 5, 7, 10];
const DAYS = Array.from({ length: 31 }, (_, i) => ({ value: String(i + 1), label: `${ordinal(i + 1)} of the month` }));

export function EmiDialog(props: { open: boolean; emi: Emi | null; onClose: () => void }) {
  const session = useOpenSession(props.open);
  return <EmiDialogBody key={session} {...props} />;
}

function EmiDialogBody({ open, emi, onClose }: { open: boolean; emi: Emi | null; onClose: () => void }) {
  const save = useSaveEmi();
  const { currency, money, date } = useFormat();
  const t = useTerms();
  const { data: categories } = useCategories();
  const normal = (categories ?? []).filter((c) => c.type === "NORMAL");
  const { fallback } = useMoneySources();
  const today = todayKey();
  const [monthsLeft, setMonthsLeft] = React.useState(() => (emi && emi.kind === "EMI" ? String(emiSummary(emi, today).remaining ?? "") : ""));
  const form = useZodForm(
    emiInputSchema,
    emi
      ? { ...toInput(emi), amount: String(emi.amount) as unknown as number, note: emi.note ?? "" }
      : {
          kind: "EMI",
          name: "",
          amount: "" as unknown as number,
          startMonth: firstMonthFor(5, today),
          endMonth: null,
          dueDay: 5,
          remindDays: 5,
          categoryId: null,
          sourceType: fallback.sourceType,
          bankName: fallback.bankName,
          note: "",
          closed: false,
        },
  );
  const err = form.errors;
  const v = form.values;

  const kind = (v.kind ?? "EMI") as EmiKind;
  const dueDay = Number(v.dueDay) || 1;
  const startMonth = v.startMonth;
  const left = Math.floor(Number(monthsLeft));
  const validLeft = monthsLeft !== "" && Number.isFinite(left) && left >= 1 && left <= 600;
  const endMonth = kind === "BILL" || !validLeft ? null : emi ? endMonthForRemaining({ ...emi, startMonth, dueDay }, left, today) : endMonthFor(startMonth, left);
  const startChoices = [monthOf(today), addMonths(monthOf(today), 1)];
  if (!startChoices.includes(startMonth)) startChoices.unshift(startMonth);
  const amount = Number(v.amount);
  const source: MoneySource = { sourceType: v.sourceType ?? "CASH", bankName: v.bankName ?? null };

  // "Months left" isn't a schema field: the last month is worked out from it, then everything is checked together.
  const [busy, setBusy] = React.useState(false);
  const onSubmit = async () => {
    for (const k of ["name", "amount", "dueDay", "endMonth", "note", "root"] as const) form.setError(k, undefined);
    const r = emiInputSchema.safeParse({ ...v, endMonth: kind === "EMI" ? endMonth : null });
    if (!r.success) {
      const seen = new Set<string>();
      for (const issue of r.error.issues) {
        const key = String(issue.path[0] ?? "root") as Parameters<typeof form.setError>[0];
        if (seen.has(key)) continue;
        seen.add(key);
        form.setError(key, key === "endMonth" && !endMonth ? "How many months are left? (1 or more)" : issue.message);
      }
      return;
    }
    setBusy(true);
    try {
      await save.mutateAsync({ ...r.data, id: emi?.id });
      toast.success(emi ? "Saved" : `${r.data.name} added. We'll remind you before each due date.`);
      onClose();
    } catch (e) {
      form.setError("root", errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      size="lg"
      title={emi ? `Edit ${emi.name}` : "Add an EMI or bill"}
      description="It shows every month in your budget and reminds you before the due date."
      footer={
        <>
          <Button variant="outline" onPress={onClose}>
            Cancel
          </Button>
          <Button loading={busy} onPress={() => void onSubmit()}>
            {emi ? "Save changes" : "Add"}
          </Button>
        </>
      }
    >
      <View accessibilityRole="radiogroup" accessibilityLabel="Type" className="flex-row gap-2">
        {(["EMI", "BILL"] as const).map((k) => {
          const K = KIND[k];
          const on = kind === k;
          const off = !!emi && emi.kind !== k;
          return (
            <Pressable
              key={k}
              accessibilityRole="radio"
              accessibilityState={{ checked: on, disabled: off }}
              disabled={off}
              onPress={() => form.set("kind", k)}
              className={cn("h-16 flex-1 items-center justify-center rounded-xl border border-border active:bg-accent", on && "border-primary bg-primary/10", off && "opacity-40")}
            >
              <View className="flex-row items-center gap-2">
                <Icon as={K.icon} size={16} className={on ? "text-primary" : "text-foreground"} />
                <Text className={cn("text-sm font-medium", on && "text-primary")}>{K.label}</Text>
              </View>
              <Text className="text-[11px] text-muted-foreground">{k === "EMI" ? "Ends after some months" : "Rent, insurance… no end"}</Text>
            </Pressable>
          );
        })}
      </View>

      <Field label="Name" error={err.name} required>
        <Input {...form.field("name")} placeholder={kind === "EMI" ? "e.g. Bike loan" : "e.g. House rent"} maxLength={60} autoComplete="off" autoCapitalize="sentences" />
      </Field>
      <View className="flex-row gap-3">
        <Field label="Amount each month" error={err.amount} required className="flex-1">
          <MoneyInput currencySymbol={currency.symbol} value={String(v.amount ?? "")} onChangeText={(x) => form.set("amount", cleanAmount(x) as unknown as number)} invalid={!!err.amount} />
        </Field>
        <Field label="Due on" error={err.dueDay} required hint="Day of every month" className="flex-1">
          <Select title="Due on" value={String(dueDay)} onChange={(d) => form.set("dueDay", Number(d))} options={DAYS} />
        </Field>
      </View>
      {kind === "EMI" && (
        <Field label={emi ? "Months left to pay" : "How many months left?"} error={err.endMonth} required>
          <Input
            keyboardType="number-pad"
            inputMode="numeric"
            maxLength={3}
            placeholder="e.g. 6"
            value={monthsLeft}
            onChangeText={(x) => {
              setMonthsLeft(x.replace(/\D/g, ""));
              form.setError("endMonth", undefined);
            }}
            invalid={!!err.endMonth}
          />
        </Field>
      )}
      <View className="flex-row gap-3">
        {!emi && (
          <Field label="First payment" className="flex-1">
            <Select title="First payment" value={startMonth} onChange={(m) => form.set("startMonth", m)} options={startChoices.map((m) => ({ value: m, label: monthLabel(m, true) }))} />
          </Field>
        )}
        <Field label="Remind me" hint="Counting the due day" className="flex-1">
          <Select
            title="Remind me"
            value={String(v.remindDays ?? 5)}
            onChange={(d) => form.set("remindDays", Number(d))}
            options={REMIND.map((d) => ({ value: String(d), label: d === 1 ? "On the due day only" : `${d} days` }))}
          />
        </Field>
      </View>
      <Field label={`Record payments in (${t.category})`} hint="When you tap Paid, the expense goes here">
        <CategorySelect categories={normal} value={(v.categoryId as string | null | undefined) ?? null} onChange={(id) => form.set("categoryId", id)} placeholder="Choose later" />
      </Field>
      <Field label="Usually paid from">
        <SourceSelect
          value={source}
          onChange={(x) => {
            form.set("sourceType", x.sourceType);
            form.set("bankName", x.bankName);
          }}
        />
      </Field>
      <Field label="Note" error={err.note}>
        <Textarea value={(v.note as string | null | undefined) ?? ""} onChangeText={(x) => form.set("note", x)} placeholder="Optional, e.g. loan number" maxLength={500} />
      </Field>
      {(kind === "BILL" || endMonth) && (
        <View className="rounded-xl bg-primary/5 px-3 py-2.5" accessibilityLiveRegion="polite">
          {kind === "EMI" && endMonth ? (
            <Text className="text-sm">
              First due <Text className="text-sm font-semibold">{date(dueDateOf(startMonth, dueDay))}</Text> · last EMI{" "}
              <Text className="text-sm font-semibold">{monthLabel(endMonth, true)}</Text>
              {validLeft && amount > 0 ? ` · ${money(left * amount)} in total` : ""}
            </Text>
          ) : (
            <Text className="text-sm">Repeats every month on the {ordinal(dueDay)} until you stop it.</Text>
          )}
        </View>
      )}
      <FormAlert message={err.root} />
    </Dialog>
  );
}

/* Paid -------------------------------------------------------------------------- */

/**
 * "Paid": the amount, the date, and whether to add it as an expense (taken
 * from the chosen account), or just tick it off because it's already recorded.
 */
export function PayDialog({ target, onClose }: { target: PayTarget | null; onClose: () => void }) {
  // Keep showing the last one while the sheet slides away.
  const [last, setLast] = React.useState(target);
  if (target && target !== last) setLast(target);
  const session = useOpenSession(!!target);
  const shown = target ?? last;
  if (!shown) return null;
  return <PayDialogBody key={session} open={!!target} target={shown} onClose={onClose} />;
}

function PayDialogBody({ open, target, onClose }: { open: boolean; target: PayTarget; onClose: () => void }) {
  const pay = usePayEmi();
  const { currency, money } = useFormat();
  const t = useTerms();
  const { data: categories } = useCategories();
  const normal = (categories ?? []).filter((c) => c.type === "NORMAL");
  const { emi, month } = target;
  const [amount, setAmount] = React.useState(String(emi.amount));
  const [paidOn, setPaidOn] = React.useState(todayKey());
  const [record, setRecord] = React.useState(true);
  const [categoryId, setCategoryId] = React.useState<string | null>(emi.categoryId);
  const [source, setSource] = React.useState<MoneySource>({ sourceType: emi.sourceType, bankName: emi.bankName });
  const [error, setError] = React.useState<string | null>(null);

  const submit = async () => {
    const n = Number(amount);
    if (record && !(n > 0)) return setError("Enter the amount you paid.");
    if (record && !categoryId) return setError(`Pick the ${t.category} to record it in.`);
    setError(null);
    try {
      await pay.mutateAsync({
        emi,
        input: { month, paidOn, record, amount: record ? n : undefined, categoryId, sourceType: source.sourceType, bankName: source.bankName },
      });
      toast.success(record ? `${emi.name}: ${money(n)} paid and added to your expenses` : `${emi.name} marked as paid`);
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={`Paid ${emi.name}?`}
      description={`${monthLabel(month, true)} · ${money(emi.amount)}`}
      footer={
        <>
          <Button variant="outline" onPress={onClose}>
            Cancel
          </Button>
          <Button icon={CheckCircle2} loading={pay.isPending} onPress={() => void submit()}>
            Paid
          </Button>
        </>
      }
    >
      <View accessibilityRole="radiogroup" accessibilityLabel="Add as an expense?" className="gap-2">
        {[
          { v: true, title: "Yes, add it to my expenses", sub: "The money is taken from the account below" },
          { v: false, title: "I already added this expense", sub: "Only mark this month as paid" },
        ].map((o) => {
          const on = record === o.v;
          return (
            <Pressable
              key={String(o.v)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              onPress={() => setRecord(o.v)}
              className={cn("rounded-xl border border-border px-3.5 py-3 active:bg-accent", on && "border-primary bg-primary/10")}
            >
              <Text className={cn("text-[15px] font-semibold", on && "text-primary")}>{o.title}</Text>
              <Text className="text-xs text-muted-foreground">{o.sub}</Text>
            </Pressable>
          );
        })}
      </View>
      {record && (
        <>
          <View className="flex-row gap-3">
            <Field label="Amount paid" required className="flex-1">
              <MoneyInput currencySymbol={currency.symbol} value={amount} onChangeText={(x) => setAmount(cleanAmount(x))} />
            </Field>
            <Field label="Paid on" required className="flex-1">
              <ExpenseDateInput value={paidOn} onChange={setPaidOn} />
            </Field>
          </View>
          <Field label={t.Category} required>
            <CategorySelect categories={normal} value={categoryId} onChange={setCategoryId} />
          </Field>
          <Field label="Paid from">
            <SourceSelect value={source} onChange={setSource} />
          </Field>
        </>
      )}
      <FormAlert message={error} />
    </Dialog>
  );
}
