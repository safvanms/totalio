"use client";

import { useEffect, useMemo } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { CalendarRange, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Switch, Textarea } from "@/components/ui/primitives";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/overlays";
import { Segmented } from "@/components/ui/select";
import { CategorySelect } from "@/components/shared/pickers";
import { MoneyInput } from "@/components/expenses/expense-form-dialog";
import { useBudgets, useCategories, useExpensePoints, useSaveBudget } from "@/hooks/use-data";
import { useFormat } from "@/hooks/use-settings";
import { useTerms } from "@/hooks/use-terms";
import { useDialogs } from "@/stores/dialog-store";
import { errorMessage } from "@/lib/api-client";
import { monthLabel, prorateFor, suggestionFor } from "@/lib/budget";
import { isValidDateKey, retentionCutoffKey, todayKey } from "@/lib/dates";
import { budgetInputSchema, type BudgetInput, type BudgetValues } from "@/lib/validation";
import { cn } from "@/lib/utils";

const ALERTS = ["50", "70", "80", "90", "100"] as const;

/** Add or edit a monthly budget (mounted once in GlobalDialogs). */
export function BudgetDialog() {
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
  const taken = useMemo(() => new Set(budgets.filter((b) => b.id !== editing?.id).map((b) => b.categoryId ?? "all")), [budgets, editing?.id]);
  const choices = useMemo(() => categories.filter((c) => c.type === "NORMAL" && !taken.has(c.id)), [categories, taken]);

  const blank = (): BudgetInput => ({
    categoryId: state.preset?.categoryId ?? choices[0]?.id ?? "all",
    amount: (state.preset?.amount ?? "") as unknown as number,
    startDate: today,
    alertAt: 80,
    rollover: false,
    note: "",
  });
  const form = useForm<BudgetInput, unknown, BudgetValues>({ resolver: zodResolver(budgetInputSchema), defaultValues: blank() });
  const err = form.formState.errors;

  useEffect(() => {
    if (!state.open) return;
    form.reset(
      editing
        ? {
            categoryId: editing.categoryId ?? "all",
            amount: editing.amount,
            startDate: editing.startDate,
            alertAt: editing.alertAt,
            rollover: editing.rollover,
            note: editing.note ?? "",
          }
        : blank(),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.open, editing?.id]);

  const categoryId = (form.watch("categoryId") as string | null) ?? "all";
  const amount = Number(form.watch("amount")) || 0;
  const startDate = form.watch("startDate");
  const catName = categoryId === "all" ? "everything" : (categories.find((c) => c.id === categoryId)?.name ?? t.category);
  const hint = useMemo(() => suggestionFor(categoryId === "all" ? null : categoryId, points, { today, earliest }), [categoryId, points, today, earliest]);
  const prorate = isValidDateKey(startDate) && amount > 0 ? prorateFor(amount, startDate) : null;
  const allTaken = taken.has("all");

  const onSubmit = form.handleSubmit(async (v) => {
    try {
      await save.mutateAsync({ ...v, id: editing?.id });
      toast.success(editing ? "Budget saved" : `Budget of ${money(v.amount)} a month set for ${catName === "everything" ? "all spending" : catName}`);
      closeBudget();
    } catch (e) {
      form.setError("root", { message: errorMessage(e) });
    }
  });

  return (
    <Dialog open={state.open} onOpenChange={(o) => !o && closeBudget()}>
      <DialogContent size="md">
        <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit budget" : "Set a monthly budget"}</DialogTitle>
            <DialogDescription>Choose a {t.category} and how much you want to spend on it each month.</DialogDescription>
          </DialogHeader>
          <DialogBody className="grid grid-cols-1 gap-4 pb-5 sm:grid-cols-2 [&>*]:min-w-0">
            <Field label={t.Category} htmlFor="budget-cat" error={err.categoryId?.message} required className="sm:col-span-2">
              <Controller
                control={form.control}
                name="categoryId"
                render={({ field }) => (
                  <CategorySelect
                    id="budget-cat"
                    categories={choices}
                    value={(field.value as string | null) ?? "all"}
                    onChange={field.onChange}
                    allowAll={allTaken ? undefined : "All spending (overall budget)"}
                  />
                )}
              />
            </Field>

            {/* What the history says, before choosing an amount */}
            <div className="rounded-xl border bg-gradient-to-br from-primary/[0.07] to-transparent p-3 text-sm sm:col-span-2">
              <p className="flex items-center gap-1.5 font-medium">
                <Sparkles className="h-4 w-4 text-primary" /> From your spending
              </p>
              {hint.usual !== null && hint.suggested !== null ? (
                <>
                  <p className="mt-1 text-muted-foreground">
                    You usually spend about <span className="font-semibold text-foreground">{money(hint.usual)}</span> a month on {catName}
                    {hint.history.length ? ` (${hint.history.map((h) => `${monthLabel(h.month)} ${money(h.spent, true)}`).slice(-3).join(" · ")})` : ""}.
                    {hint.thisMonth > 0 && <> So far this month: {money(hint.thisMonth)}.</>}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <Button type="button" size="sm" variant="outline" onClick={() => form.setValue("amount", hint.suggested!, { shouldValidate: true, shouldDirty: true })}>
                      Use {money(hint.suggested)}
                    </Button>
                    <span className="text-xs text-muted-foreground">Your usual spend plus 5% headroom, rounded.</span>
                  </div>
                </>
              ) : (
                <p className="mt-1 text-muted-foreground">
                  Not enough history for {catName} yet. Start with a rough amount; advice gets sharper after a month or two of entries.
                </p>
              )}
            </div>

            <Field label="Monthly budget" htmlFor="budget-amount" error={err.amount?.message} required>
              <MoneyInput id="budget-amount" currencySymbol={currency.symbol} placeholder="0.00" aria-invalid={!!err.amount} {...form.register("amount")} />
            </Field>
            <Field label="Starts on" htmlFor="budget-start" error={err.startDate?.message} required>
              <Input id="budget-start" type="date" min={earliest} aria-invalid={!!err.startDate} {...form.register("startDate")} />
            </Field>

            {prorate && prorate.activeDays < prorate.totalDays && (
              <p className="flex items-start gap-2 rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground sm:col-span-2">
                <CalendarRange className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                <span>
                  Starting {date(startDate)}, {monthLabel(startDate.slice(0, 7), true)} counts the remaining{" "}
                  <span className="font-semibold text-foreground">
                    {prorate.activeDays} of {prorate.totalDays} days ({prorate.pct}%)
                  </span>
                  : a budget of <span className="font-semibold text-foreground">{money(prorate.amount)}</span> for that month, then the full {money(amount)} every month.
                </span>
              </p>
            )}

            <Field label="Warn me when used" hint="You'll see a warning once this share of the month's budget is spent." className="sm:col-span-2">
              <Controller
                control={form.control}
                name="alertAt"
                render={({ field }) => (
                  <Segmented
                    fill
                    ariaLabel="Warn me when used"
                    value={String(field.value ?? 80) as (typeof ALERTS)[number]}
                    onChange={(v) => field.onChange(Number(v))}
                    options={ALERTS.map((a) => ({ value: a, label: `${a}%` }))}
                  />
                )}
              />
            </Field>

            <Controller
              control={form.control}
              name="rollover"
              render={({ field }) => (
                <label htmlFor="budget-rollover" className={cn("flex cursor-pointer items-start justify-between gap-4 rounded-xl border p-3 sm:col-span-2", field.value && "border-primary/40 bg-primary/[0.04]")}>
                  <span>
                    <span className="block text-sm font-medium">Roll over unused money</span>
                    <span className="block text-xs text-muted-foreground">What&apos;s left at the end of a month is added to the next month&apos;s budget.</span>
                  </span>
                  <Switch id="budget-rollover" checked={!!field.value} onCheckedChange={field.onChange} />
                </label>
              )}
            />

            <Field label="Note" htmlFor="budget-note" error={err.note?.message} className="sm:col-span-2">
              <Textarea id="budget-note" rows={2} placeholder="Optional, e.g. groceries and eating out" maxLength={300} {...form.register("note")} />
            </Field>
            {err.root && (
              <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive sm:col-span-2">
                {err.root.message}
              </p>
            )}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={closeBudget}>
              Cancel
            </Button>
            <Button type="submit" loading={form.formState.isSubmitting}>
              {editing ? "Save changes" : "Set budget"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
