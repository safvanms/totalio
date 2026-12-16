"use client";

import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { addDays, endOfMonth, format, startOfMonth } from "date-fns";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/overlays";
import { Field, Input, Textarea } from "@/components/ui/primitives";
import { MoneyInput } from "@/components/expenses/expense-form-dialog";
import { useSaveCash } from "@/hooks/use-data";
import { useFormat } from "@/hooks/use-settings";
import { errorMessage } from "@/lib/api-client";
import { daysInRange, toDateKey, todayKey, retentionCutoffKey } from "@/lib/dates";
import { cashInputSchema, type CashInput, type CashValues } from "@/lib/validation";
import { cn, pluralize } from "@/lib/utils";
import { useDialogs } from "@/stores/dialog-store";
import { SourcePicker } from "./source-fields";
import { sourceLabel } from "@/lib/sources";
import { celebrate } from "@/components/shared/success-burst";

const TITLES = ["Salary", "Bonus", "Commission", "Increment", "Gift", "Other income"];

function periods(): { label: string; from: string; to: string }[] {
  const now = new Date();
  const today = todayKey();
  return [
    { label: "This month", from: toDateKey(startOfMonth(now)), to: toDateKey(endOfMonth(now)) },
    { label: "Rest of month", from: today, to: toDateKey(endOfMonth(now)) },
    { label: "Next 7 days", from: today, to: toDateKey(addDays(now, 6)) },
    { label: "Today only", from: today, to: today },
  ];
}

export function CashDialog() {
  const { cash: state, closeCash } = useDialogs();
  const editing = state.entry ?? null;
  const save = useSaveCash();
  const { currency, money, date } = useFormat();

  const form = useForm<CashInput, unknown, CashValues>({
    resolver: zodResolver(cashInputSchema),
    defaultValues: { title: "", amount: "" as unknown as number, startDate: todayKey(), endDate: todayKey(), note: "", sourceType: "CASH", bankName: "" },
  });
  const err = form.formState.errors;

  useEffect(() => {
    if (!state.open) return;
    const month = periods()[0];
    form.reset(
      editing
        ? {
            title: editing.title,
            amount: editing.amount,
            startDate: editing.startDate,
            endDate: editing.endDate,
            note: editing.note ?? "",
            sourceType: editing.sourceType ?? "CASH",
            bankName: editing.bankName ?? "",
          }
        : { title: "", amount: "" as unknown as number, startDate: month.from, endDate: month.to, note: "", sourceType: "CASH", bankName: "" },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.open, editing]);

  const [title, startDate, endDate, amount, sourceType, bankName] = form.watch(["title", "startDate", "endDate", "amount", "sourceType", "bankName"]);
  const validRange = !!startDate && !!endDate && endDate >= startDate;
  const days = validRange ? daysInRange(startDate, endDate) : 0;

  const onSubmit = form.handleSubmit(async (v) => {
    try {
      await save.mutateAsync({ ...v, id: editing?.id });
      closeCash();
      if (editing) toast.success("Saved");
      else celebrate(`${money(v.amount)} added`, `to ${sourceLabel(v)}`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  });

  return (
    <Dialog open={state.open} onOpenChange={(o) => !o && closeCash()}>
      <DialogContent size="md">
        <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit money added" : "Add money"}</DialogTitle>
            <DialogDescription>Expenses dated within this period are deducted from it on your dashboard.</DialogDescription>
          </DialogHeader>
          <DialogBody className="grid grid-cols-1 gap-4 pb-5 sm:grid-cols-2 [&>*]:min-w-0">
            <Field label="Name" htmlFor="cash-title" error={err.title?.message} required className="sm:col-span-2">
              <Input
                id="cash-title"
                placeholder="e.g. Salary"
                maxLength={60}
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                data-1p-ignore
                data-lpignore="true"
                aria-invalid={!!err.title}
                {...form.register("title")}
              />
              <div className="flex flex-wrap gap-1.5" aria-label="Quick names">
                {TITLES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => form.setValue("title", t, { shouldValidate: true, shouldDirty: true })}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      title === t && "border-primary bg-primary/10 text-primary",
                    )}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="Amount" htmlFor="cash-amount" error={err.amount?.message} required className="sm:col-span-2">
              <MoneyInput id="cash-amount" currencySymbol={currency.symbol} placeholder="0.00" aria-invalid={!!err.amount} {...form.register("amount")} />
            </Field>
            <div className="space-y-2 sm:col-span-2">
              <p className="text-sm font-medium">Where is it?</p>
              <SourcePicker
                idPrefix="cash"
                value={{ sourceType: sourceType === "BANK" ? "BANK" : "CASH", bankName: bankName ?? null }}
                onChange={(v) => {
                  form.setValue("sourceType", v.sourceType, { shouldDirty: true });
                  form.setValue("bankName", v.bankName ?? "", { shouldDirty: true, shouldValidate: true });
                }}
              />
              {err.bankName && <p className="text-xs text-destructive">{err.bankName.message}</p>}
            </div>
            <div className="space-y-2 sm:col-span-2">
              <p className="text-sm font-medium">Period</p>
              <div className="flex flex-wrap gap-1.5">
                {periods().map((p) => {
                  const active = startDate === p.from && endDate === p.to;
                  return (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        form.setValue("startDate", p.from, { shouldValidate: true, shouldDirty: true });
                        form.setValue("endDate", p.to, { shouldValidate: true, shouldDirty: true });
                      }}
                      className={cn(
                        "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        active && "border-primary bg-primary/10 text-primary",
                      )}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:col-span-2 [&>*]:min-w-0">
              <Field label="From" htmlFor="cash-start" error={err.startDate?.message} required>
                <Input id="cash-start" type="date" min={retentionCutoffKey()} max={todayKey()} aria-invalid={!!err.startDate} {...form.register("startDate")} />
              </Field>
              <Field label="Until" htmlFor="cash-end" error={err.endDate?.message} required>
                <Input id="cash-end" type="date" min={startDate || retentionCutoffKey()} aria-invalid={!!err.endDate} {...form.register("endDate")} />
              </Field>
            </div>
            {validRange && (
              <p className="-mt-1 rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground sm:col-span-2" aria-live="polite">
                {Number(amount) > 0 ? <span className="font-medium text-foreground">{money(Number(amount))}</span> : "This money"} covers{" "}
                {date(startDate)}
                {startDate !== endDate && <> – {date(endDate)}</>} ({pluralize(days, "day")}). Nothing carries over after{" "}
                {format(new Date(`${endDate}T00:00:00`), "d MMM")}.
              </p>
            )}
            <Field label="Note" htmlFor="cash-note" error={err.note?.message} className="sm:col-span-2">
              <Textarea id="cash-note" rows={2} placeholder="Optional" maxLength={500} {...form.register("note")} />
            </Field>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={closeCash}>
              Cancel
            </Button>
            <Button type="submit" loading={form.formState.isSubmitting}>
              {editing ? "Save changes" : "Add money"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
