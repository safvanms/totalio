import * as React from "react";
import { Pressable, View } from "react-native";
import { CalendarRange, PiggyBank, Sparkles } from "lucide-react-native";
import { Button, Dialog, Field, Icon, Segmented, Select, Switch, Text, Textarea, toast } from "~/components/ui";
import { CategoryIcon } from "~/components/shared/common";
import { DateField } from "~/components/shared/date-field";
import { useBudgets, useCategories, useExpensePoints, useSaveBudget } from "~/hooks/use-data";
import { useFormat } from "~/hooks/use-settings";
import { useTerms } from "~/hooks/use-terms";
import { useZodForm } from "~/hooks/use-form";
import { errorMessage } from "~/lib/api";
import { cn } from "~/lib/utils";
import { useDialogs } from "~/stores/dialog-store";
import { monthLabel, prorateFor, suggestionFor } from "@/lib/budget";
import { isValidDateKey, retentionCutoffKey, todayKey } from "@/lib/dates";
import { budgetInputSchema } from "@/lib/validation";
import { FormAlert, MoneyInput, cleanAmount, useOpenSession } from "~/features/cash/kit";

const ALERTS = ["50", "70", "80", "90", "100"] as const;

/** Add or edit a monthly budget (mounted once in GlobalDialogs, opened with useDialogs().openBudget). */
export function BudgetDialog() {
  const open = useDialogs((s) => s.budget.open);
  const session = useOpenSession(open);
  return <BudgetDialogBody key={session} />;
}

function BudgetDialogBody() {
  const { budget: state, closeBudget } = useDialogs();
  const editing = state.budget ?? null;
  const t = useTerms();
  const { money, currency, date } = useFormat();
  const save = useSaveBudget();
  const { data: categories = [] } = useCategories();
  const { data: budgets = [] } = useBudgets();
  const today = todayKey();
  const earliest = retentionCutoffKey();
  const { data: points = [] } = useExpensePoints({ from: earliest, to: today }, { enabled: state.open });

  // Normal categories that don't have a budget yet (plus the one being edited).
  const taken = React.useMemo(() => new Set(budgets.filter((b) => b.id !== editing?.id).map((b) => b.categoryId ?? "all")), [budgets, editing?.id]);
  const choices = React.useMemo(() => categories.filter((c) => c.type === "NORMAL" && !taken.has(c.id)), [categories, taken]);
  const allTaken = taken.has("all");

  const form = useZodForm(
    budgetInputSchema,
    editing
      ? {
          categoryId: editing.categoryId ?? "all",
          amount: String(editing.amount) as unknown as number,
          startDate: editing.startDate,
          alertAt: editing.alertAt,
          rollover: editing.rollover,
          note: editing.note ?? "",
        }
      : {
          categoryId: state.preset?.categoryId ?? choices[0]?.id ?? "all",
          amount: (state.preset?.amount != null ? String(state.preset.amount) : "") as unknown as number,
          startDate: today,
          alertAt: 80,
          rollover: false,
          note: "",
        },
  );
  const e = form.errors;

  // Categories can arrive after the sheet opens: pick the first free one then.
  React.useEffect(() => {
    if (!editing && !state.preset?.categoryId && form.values.categoryId === "all" && allTaken && choices[0]) form.set("categoryId", choices[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choices.length, allTaken]);

  const categoryId = (form.values.categoryId as string | null) ?? "all";
  const amount = Number(form.values.amount) || 0;
  const startDate = form.values.startDate;
  const catName = categoryId === "all" ? "everything" : (categories.find((c) => c.id === categoryId)?.name ?? t.category);
  const hint = React.useMemo(() => suggestionFor(categoryId === "all" ? null : categoryId, points, { today, earliest }), [categoryId, points, today, earliest]);
  const prorate = isValidDateKey(startDate) && amount > 0 ? prorateFor(amount, startDate) : null;

  const options = [
    ...(allTaken
      ? []
      : [
          {
            value: "all",
            label: "All spending (overall budget)",
            left: <Icon as={PiggyBank} size={18} className="text-primary" />,
            tile: (
              <View className="h-12 w-12 items-center justify-center rounded-full border border-primary/20 bg-primary/10">
                <Icon as={PiggyBank} size={20} className="text-primary" />
              </View>
            ),
          },
        ]),
    ...choices.map((c) => ({
      value: c.id,
      label: c.name,
      description: c.code,
      left: <CategoryIcon icon={c.icon} color={c.color} size="xs" />,
      tile: <CategoryIcon icon={c.icon} color={c.color} size="lg" className="rounded-full" />,
    })),
  ];

  const onSubmit = form.handleSubmit(async (v) => {
    try {
      await save.mutateAsync({ ...v, id: editing?.id });
      toast.success(editing ? "Budget saved" : `Budget of ${money(v.amount)} a month set for ${catName === "everything" ? "all spending" : catName}`);
      closeBudget();
    } catch (err) {
      form.setError("root", errorMessage(err));
    }
  });

  return (
    <Dialog
      open={state.open}
      onOpenChange={(o) => !o && closeBudget()}
      size="lg"
      title={editing ? "Edit budget" : "Set a monthly budget"}
      footer={
        <>
          <Button variant="outline" onPress={closeBudget}>
            Cancel
          </Button>
          <Button loading={form.submitting} onPress={onSubmit}>
            {editing ? "Save changes" : "Set budget"}
          </Button>
        </>
      }
    >
      <Field label={t.Category} error={e.categoryId} required>
        <Select grid title={`Choose a ${t.category}`} value={categoryId} onChange={(v) => form.set("categoryId", v)} options={options} placeholder={`Choose a ${t.category}`} />
      </Field>

      {/* What the history says, before choosing an amount */}
      <View className="rounded-xl border border-border bg-primary/5 p-3">
        <View className="flex-row items-center gap-1.5">
          <Icon as={Sparkles} size={16} className="text-primary" />
          <Text className="text-sm font-medium">From your spending</Text>
        </View>
        {hint.usual !== null && hint.suggested !== null ? (
          <>
            <Text className="mt-1 text-sm text-muted-foreground">
              You usually spend about <Text className="text-sm font-semibold text-foreground">{money(hint.usual)}</Text> a month on {catName}
              {hint.history.length
                ? ` (${hint.history
                    .map((h) => `${monthLabel(h.month)} ${money(h.spent, true)}`)
                    .slice(-3)
                    .join(" · ")})`
                : ""}
              .{hint.thisMonth > 0 ? ` So far this month: ${money(hint.thisMonth)}.` : ""}
            </Text>
            <View className="mt-2 flex-row flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" onPress={() => form.set("amount", String(hint.suggested) as unknown as number)}>
                {`Use ${money(hint.suggested)}`}
              </Button>
            </View>
          </>
        ) : (
          <Text className="mt-1 text-sm text-muted-foreground">
            Not enough history for {catName} yet. Start with a rough amount; advice gets sharper after a month or two of entries.
          </Text>
        )}
      </View>

      <View className="flex-row gap-3">
        <Field label="Monthly budget" error={e.amount} required className="flex-1">
          <MoneyInput currencySymbol={currency.symbol} value={String(form.values.amount ?? "")} onChangeText={(v) => form.set("amount", cleanAmount(v) as unknown as number)} invalid={!!e.amount} />
        </Field>
        <Field label="Starts on" error={e.startDate} required className="flex-1">
          <DateField value={startDate} onChange={(d) => d && form.set("startDate", d)} min={earliest} invalid={!!e.startDate} />
        </Field>
      </View>

      {prorate && prorate.activeDays < prorate.totalDays ? (
        <View className="flex-row items-start gap-2 rounded-lg bg-muted/60 px-3 py-2">
          <Icon as={CalendarRange} size={14} className="mt-0.5 text-primary" />
          <Text className="flex-1 text-xs text-muted-foreground">
            Starting {date(startDate)}, {monthLabel(startDate.slice(0, 7), true)} counts the remaining{" "}
            <Text className="text-xs font-semibold text-foreground">
              {prorate.activeDays} of {prorate.totalDays} days ({prorate.pct}%)
            </Text>
            : a budget of <Text className="text-xs font-semibold text-foreground">{money(prorate.amount)}</Text> for that month, then the full {money(amount)} every month.
          </Text>
        </View>
      ) : null}

      <Field label="Warn me when used" error={e.alertAt}>
        <Segmented
          size="sm"
          value={String(form.values.alertAt ?? 80) as (typeof ALERTS)[number]}
          onChange={(v) => form.set("alertAt", Number(v))}
          options={ALERTS.map((a) => ({ value: a, label: `${a}%` }))}
        />
      </Field>

      <Pressable
        onPress={() => form.set("rollover", !form.values.rollover)}
        accessibilityRole="switch"
        accessibilityState={{ checked: !!form.values.rollover }}
        className={cn("flex-row items-center justify-between gap-4 rounded-xl border border-border p-3", form.values.rollover && "border-primary/40 bg-primary/5")}
      >
        <View className="min-w-0 flex-1">
          <Text className="text-sm font-medium">Roll over unused money</Text>
          <Text className="text-xs text-muted-foreground">What's left at the end of a month is added to the next month's budget.</Text>
        </View>
        <Switch checked={!!form.values.rollover} onCheckedChange={(v) => form.set("rollover", v)} accessibilityLabel="Roll over unused money" />
      </Pressable>

      <Field label="Note" error={e.note}>
        <Textarea value={(form.values.note as string | null | undefined) ?? ""} onChangeText={(v) => form.set("note", v)} placeholder="Optional, e.g. groceries and eating out" maxLength={300} />
      </Field>
      <FormAlert message={e.root} />
    </Dialog>
  );
}
