"use client";

import { useEffect, useMemo } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { DateField } from "@/components/shared/date-field";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/overlays";
import { Field, Input, Textarea } from "@/components/ui/primitives";
import { CategorySelect } from "@/components/shared/pickers";
import { EmptyState } from "@/components/shared/common";
import { useCategories, useCreateExpenses, useUpdateExpense } from "@/hooks/use-data";
import { useFormat } from "@/hooks/use-settings";
import { errorMessage } from "@/lib/api-client";
import { formatDateKey, todayKey, retentionCutoffKey } from "@/lib/dates";
import { expenseInputSchema, type ExpenseInput, type ExpenseValues } from "@/lib/validation";
import { useDialogs } from "@/stores/dialog-store";
import { Plus, Shapes } from "lucide-react";
import { SourceSelect, useMoneySources, useShowSourceSelect } from "@/components/cash/source-fields";
import { useFundsCheck } from "@/components/cash/funds-warning";
import { normalizeSource, toOption } from "@/lib/sources";
import { useTerms } from "@/hooks/use-terms";
import { BillScan, matchCategory, type BillFillOptions } from "@/components/expenses/bill-scan";
import type { BillScanResult } from "@/lib/bill-scan-types";

export function MoneyInput({ currencySymbol, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { currencySymbol: string }) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">{currencySymbol}</span>
      <Input inputMode="decimal" type="number" step="0.01" min="0" className="tabular pl-9" {...props} />
    </div>
  );
}

/** The expense date picker, the same everywhere an expense is added: only dates that can be saved. */
export function ExpenseDateInput(props: Omit<React.ComponentProps<typeof DateField>, "min" | "max">) {
  return <DateField min={retentionCutoffKey()} max={todayKey()} {...props} />;
}

export function ExpenseFormDialog() {
  const { expense: state, closeExpense, openCategory } = useDialogs();
  const editing = state.expense ?? null;
  const { data: categories = [] } = useCategories();
  const normal = useMemo(() => categories.filter((c) => c.type === "NORMAL"), [categories]);
  const t = useTerms();
  const create = useCreateExpenses();
  const update = useUpdateExpense();
  const { currency } = useFormat();
  const sources = useMoneySources();
  const confirmFunds = useFundsCheck();

  const form = useForm<ExpenseInput, unknown, ExpenseValues>({
    resolver: zodResolver(expenseInputSchema),
    defaultValues: { categoryId: "", particular: "", amount: "" as unknown as number, expenseDate: todayKey(), description: "", notes: "", sourceType: "CASH", bankName: null },
  });

  useEffect(() => {
    if (!state.open) return;
    form.reset(
      editing
        ? {
            categoryId: editing.categoryId,
            particular: editing.particular,
            amount: editing.amount,
            expenseDate: editing.expenseDate,
            description: editing.description ?? "",
            notes: editing.notes ?? "",
            ...normalizeSource(editing.sourceType, editing.bankName),
          }
        : {
            categoryId: state.categoryId ?? (normal.length === 1 ? normal[0].id : ""),
            particular: "",
            amount: "" as unknown as number,
            expenseDate: todayKey(),
            description: "",
            notes: "",
            sourceType: sources.fallback.sourceType,
            bankName: sources.fallback.bankName,
          },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.open, editing?.id]);

  const submit = (another: boolean) =>
    form.handleSubmit(async (v) => {
      // Warn when the account doesn't have enough left (only if amount, account or date changed when editing).
      const changed =
        !editing ||
        editing.amount !== v.amount ||
        editing.expenseDate !== v.expenseDate ||
        toOption(editing).key !== toOption(v).key;
      if (changed && !(await confirmFunds([v], { replacing: editing?.id }))) return;
      try {
        if (editing) {
          await update.mutateAsync({ id: editing.id, input: v });
          closeExpense();
        } else {
          await create.mutateAsync([v]);
          if (another) {
            form.reset({ ...v, particular: "", amount: "" as unknown as number, description: "", notes: "" });
            setTimeout(() => form.setFocus("particular"), 0);
          } else closeExpense();
        }
      } catch (e) {
        form.setError("root", { message: errorMessage(e) });
      }
    });

  /** A bill was read: fill the form, and list anything the user should check. */
  const fillFromBill = (r: BillScanResult, { replace }: BillFillOptions): string[] => {
    const notes: string[] = [];
    const opts = { shouldDirty: true, shouldValidate: true } as const;
    const cat = matchCategory(r, normal);
    if (cat) form.setValue("categoryId", cat.id, opts);
    else if (!form.getValues("categoryId")) notes.push(`Choose a ${t.category}: we couldn't tell which one fits${r.categoryHint ? ` (looks like ${r.categoryHint})` : ""}.`);
    const name = (r.title || r.merchant || "").slice(0, 120);
    // Another bill replaces the last one: nothing of the old bill stays where the new one has no value.
    if (name || replace) form.setValue("particular", name, opts);
    if (r.total != null) form.setValue("amount", r.total, opts);
    else if (replace) form.resetField("amount");
    else notes.push("We couldn't read the total. Please enter the amount.");
    if (r.currency && r.currency !== currency.code) notes.push(`The bill is in ${r.currency}, your amounts are in ${currency.code}. Convert the amount if needed.`);
    if (r.date && r.date >= retentionCutoffKey() && r.date <= todayKey()) form.setValue("expenseDate", r.date, opts);
    else if (r.date) notes.push(`The bill is dated ${formatDateKey(r.date, "dd MMM yyyy")}, outside the dates you can add, so today's date is used.`);
    else notes.push("No date found on the bill, so today's date is used.");
    const desc = [r.merchant && r.merchant !== name ? r.merchant : null, r.billNumber ? `Bill no. ${r.billNumber}` : null].filter(Boolean).join(" · ");
    form.setValue("description", desc.slice(0, 500), opts);
    const items = r.items.map((i) => (i.amount != null ? `${i.name}: ${i.amount}` : i.name)).join("\n");
    form.setValue("notes", items.slice(0, 1000), opts);
    if (r.problem) notes.push(r.problem);
    if (r.confidence === "low" && !r.problem) notes.push("Parts of the bill were hard to read. Please check the amount and date.");
    return notes;
  };

  const err = form.formState.errors;
  const [srcType, srcBank] = form.watch(["sourceType", "bankName"]);
  const source = normalizeSource(srcType, srcBank);
  const showSource = useShowSourceSelect(editing);

  return (
    <Dialog open={state.open} onOpenChange={(o) => !o && closeExpense()}>
      <DialogContent size="md">
        {normal.length === 0 && !editing ? (
          <>
            <DialogHeader>
              <DialogTitle>Add expenses</DialogTitle>
              <DialogDescription className="sr-only">No {t.categories}</DialogDescription>
            </DialogHeader>
            <EmptyState
              icon={Shapes}
              title={`Create a ${t.category} first`}
              description={t.business ? "Entries are recorded in ledgers such as Rent, Electricity or Staff salaries." : "Expenses live inside normal categories such as Train Tickets or Food."}
              action={
                <Button
                  onClick={() => {
                    closeExpense();
                    openCategory({ type: "NORMAL" });
                  }}
                >
                  Create category
                </Button>
              }
            />
          </>
        ) : (
          <form onSubmit={submit(false)} className="flex min-h-0 flex-1 flex-col" noValidate>
            <DialogHeader>
              <DialogTitle>{editing ? "Edit expense" : "Add expense"}</DialogTitle>
              <DialogDescription className="sr-only">{editing ? "Edit this expense" : "Add one expense"}</DialogDescription>
            </DialogHeader>
            <DialogBody className="grid grid-cols-1 gap-4 pb-5 sm:grid-cols-2 [&>*]:min-w-0">
              {!editing && (
                <div className="sm:col-span-2">
                  {/* key: a fresh scanner each time the dialog opens */}
                  <BillScan key={String(state.open)} onResult={fillFromBill} />
                </div>
              )}
              <Field label={t.Category} error={err.categoryId?.message} required className="sm:col-span-2">
                <Controller
                  control={form.control}
                  name="categoryId"
                  render={({ field }) => (
                    <div className="flex gap-2">
                      <CategorySelect categories={normal} value={field.value || null} onChange={field.onChange} invalid={!!err.categoryId} className="min-w-0 flex-1" />
                      {/* Opens over this dialog: what's typed here stays, and the new one is selected once created. */}
                      <Button
                        type="button"
                        variant="outline"
                        className="shrink-0 px-3 text-primary hover:text-primary"
                        title={`New ${t.category}`}
                        onClick={() => openCategory({ type: "NORMAL", onCreated: (c) => form.setValue("categoryId", c.id, { shouldValidate: true, shouldDirty: true }) })}
                      >
                        <Plus /> New {t.Category}
                      </Button>
                    </div>
                  )}
                />
              </Field>
              <Field label="Particular" htmlFor="exp-particular" error={err.particular?.message} required className="sm:col-span-2">
                <Input
                  id="exp-particular"
                  placeholder="Add expense name"
                  maxLength={120}
                  autoFocus={!editing}
                  aria-invalid={!!err.particular}
                  {...form.register("particular")}
                />
              </Field>
              <Field label="Amount" htmlFor="exp-amount" error={err.amount?.message} required>
                <MoneyInput id="exp-amount" currencySymbol={currency.symbol} placeholder="0.00" className="tabular pl-9 font-semibold text-destructive placeholder:font-normal" aria-invalid={!!err.amount} {...form.register("amount")} />
              </Field>
              <Field label="Date" htmlFor="exp-date" error={err.expenseDate?.message} required>
                <Controller control={form.control} name="expenseDate" render={({ field }) => <ExpenseDateInput id="exp-date" invalid={!!err.expenseDate} value={String(field.value ?? "")} onChange={field.onChange} />} />
              </Field>
              {showSource && (
                <Field label="Paid from" htmlFor="exp-source" className="sm:col-span-2">
                  <SourceSelect
                    id="exp-source"
                    value={source}
                    onChange={(v) => {
                      form.setValue("sourceType", v.sourceType, { shouldDirty: true });
                      form.setValue("bankName", v.bankName, { shouldDirty: true });
                    }}
                  />
                </Field>
              )}
              <Field label="Description" htmlFor="exp-desc" error={err.description?.message} className="sm:col-span-2">
                <Input id="exp-desc" placeholder="Optional" maxLength={500} {...form.register("description")} />
              </Field>
              <Field label="Notes" htmlFor="exp-notes" error={err.notes?.message} className="sm:col-span-2">
                <Textarea id="exp-notes" rows={2} placeholder="Optional" maxLength={1000} {...form.register("notes")} />
              </Field>
              {err.root && (
                <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive sm:col-span-2">
                  {err.root.message}
                </p>
              )}
            </DialogBody>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={closeExpense}>
                Cancel
              </Button>
              {!editing && (
                <Button type="button" variant="secondary" onClick={submit(true)} disabled={form.formState.isSubmitting}>
                  <span className="sm:hidden">Save &amp; new</span>
                  <span className="hidden sm:inline">Save &amp; add another</span>
                </Button>
              )}
              <Button type="submit" loading={form.formState.isSubmitting}>
                {editing ? "Save changes" : "Add expense"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
