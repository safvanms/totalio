"use client";

import { useEffect } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { addDays, endOfMonth, startOfMonth } from "date-fns";
import { toast } from "sonner";
import { DateField } from "@/components/shared/date-field";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/overlays";
import { Field, Input, Textarea } from "@/components/ui/primitives";
import { useSaveCash } from "@/hooks/use-data";
import { useFormat } from "@/hooks/use-settings";
import { errorMessage } from "@/lib/api-client";
import { toDateKey, todayKey, retentionCutoffKey } from "@/lib/dates";
import { cashInputSchema, type CashInput, type CashValues } from "@/lib/validation";
import { cn } from "@/lib/utils";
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
  const { currency, money } = useFormat();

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
        : { title: "", amount: "" as unknown as number, startDate: month.from, endDate: month.to, note: "", sourceType: state.source?.sourceType ?? "CASH", bankName: state.source?.bankName ?? "" },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.open, editing]);

  const [title, startDate, endDate, amount, sourceType, bankName] = form.watch(["title", "startDate", "endDate", "amount", "sourceType", "bankName"]);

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
            <DialogDescription className="sr-only">Expenses dated within this period are deducted from it on your dashboard.</DialogDescription>
          </DialogHeader>
          <DialogBody className="grid grid-cols-1 gap-4 pb-5 sm:grid-cols-2 [&>*]:min-w-0">
            {/* The amount first: big, green and centred (money coming in). */}
            <div className="rounded-2xl bg-success/[0.08] px-4 py-4 text-center sm:col-span-2">
              <label htmlFor="cash-amount" className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Amount <span className="text-destructive">*</span>
              </label>
              <div
                className={cn(
                  "mx-auto mt-1.5 flex h-16 max-w-xs cursor-text items-center justify-center gap-1 rounded-xl border border-success/25 bg-background px-4 text-success transition-shadow focus-within:border-success focus-within:ring-2 focus-within:ring-success/25",
                  err.amount && "border-destructive",
                )}
                onClick={() => document.getElementById("cash-amount")?.focus()}
              >
                <span className="text-2xl font-semibold">{currency.symbol}</span>
                <input
                  id="cash-amount"
                  inputMode="decimal"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0"
                  autoFocus={!editing}
                  aria-invalid={!!err.amount}
                  {...form.register("amount")}
                  style={{ width: `${Math.max(1, String(amount ?? "").length || 1) + 0.6}ch` }}
                  className="tabular max-w-full bg-transparent text-4xl font-bold text-success outline-none placeholder:text-success/40 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
              </div>
              {err.amount && <p className="mt-1.5 text-xs text-destructive">{err.amount.message}</p>}
            </div>
            <Field label="Particulars" htmlFor="cash-title" error={err.title?.message} required className="sm:col-span-2">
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
                <Controller control={form.control} name="startDate" render={({ field }) => <DateField id="cash-start" min={retentionCutoffKey()} max={todayKey()} invalid={!!err.startDate} value={String(field.value ?? "")} onChange={field.onChange} />} />
              </Field>
              <Field label="Until" htmlFor="cash-end" error={err.endDate?.message} required>
                <Controller control={form.control} name="endDate" render={({ field }) => <DateField id="cash-end" min={startDate || retentionCutoffKey()} invalid={!!err.endDate} value={String(field.value ?? "")} onChange={field.onChange} />} />
              </Field>
            </div>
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
