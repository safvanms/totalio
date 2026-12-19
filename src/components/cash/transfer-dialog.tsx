"use client";

import { useEffect, useMemo } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertTriangle, ArrowDown } from "lucide-react";
import { toast } from "sonner";
import { DateField } from "@/components/shared/date-field";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/overlays";
import { Field, Textarea } from "@/components/ui/primitives";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MoneyInput } from "@/components/expenses/expense-form-dialog";
import { celebrate } from "@/components/shared/success-burst";
import { useTransferCash } from "@/hooks/use-data";
import { useFormat } from "@/hooks/use-settings";
import { errorMessage } from "@/lib/api-client";
import { balancesBySource, type CashPosition } from "@/lib/cash";
import { todayKey } from "@/lib/dates";
import { toMinor } from "@/lib/money";
import { sourceKey, sourceLabel } from "@/lib/sources";
import type { ExpensePoint } from "@/lib/types";
import { cashTransferSchema, type CashTransferInput, type CashTransferValues } from "@/lib/validation";
import { SourceIcon, SourcePicker } from "./source-fields";

/**
 * Move money between accounts (a contra entry): e.g. withdraw ₹2,000 from SBI
 * into cash in hand, or deposit cash into a bank. The combined balance stays
 * the same; one account goes down and the other up by the same amount.
 * Only within the current period, since that's the money the accounts hold.
 */
export function TransferDialog({
  open,
  onOpenChange,
  position,
  points,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  position: CashPosition;
  points: ExpensePoint[];
}) {
  const { currency, money } = useFormat();
  const transfer = useTransferCash();
  const accounts = useMemo(() => balancesBySource(position, points), [position, points]);
  const from = position.state === "active" ? position.from : todayKey();

  const form = useForm<CashTransferInput, unknown, CashTransferValues>({
    resolver: zodResolver(cashTransferSchema),
    defaultValues: { fromType: "CASH", fromBank: null, toType: "BANK", toBank: "", amount: "" as unknown as number, date: todayKey(), note: "" },
  });
  const err = form.formState.errors;

  useEffect(() => {
    if (!open) return;
    // From: the account with the most money. To: cash in hand, or the first other account.
    const richest = [...accounts].sort((a, b) => b.balance - a.balance)[0];
    const src = richest ?? { sourceType: "CASH" as const, bankName: null, key: "cash" };
    const other = src.key === "cash" ? accounts.find((a) => a.key !== "cash") : null;
    const dst = src.key === "cash" ? { sourceType: "BANK" as const, bankName: other?.bankName ?? "" } : { sourceType: "CASH" as const, bankName: null };
    form.reset({
      fromType: src.sourceType,
      fromBank: src.bankName,
      toType: dst.sourceType,
      toBank: dst.bankName,
      amount: "" as unknown as number,
      date: todayKey(),
      note: "",
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const [fromType, fromBank, toType, toBank, amount] = form.watch(["fromType", "fromBank", "toType", "toBank", "amount"]);
  const fromSrc = { sourceType: fromType, bankName: fromBank ?? null };
  const toSrc = { sourceType: toType, bankName: toBank ?? null };
  const fromRow = accounts.find((a) => a.key === sourceKey(fromSrc));
  const available = fromRow?.balance ?? 0;
  const n = Number(amount);
  const tooMuch = n > 0 && toMinor(n) > toMinor(available);

  const onSubmit = form.handleSubmit(async (v) => {
    try {
      await transfer.mutateAsync(v);
      onOpenChange(false);
      celebrate(`${money(v.amount)} moved`, `${sourceLabel({ sourceType: v.fromType, bankName: v.fromBank })} → ${sourceLabel({ sourceType: v.toType, bankName: v.toBank })}`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md">
        <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
          <DialogHeader>
            <DialogTitle>Transfer between accounts</DialogTitle>
            <DialogDescription className="sr-only">Move money from one account to another, e.g. withdraw cash from a bank. Your total stays the same.</DialogDescription>
          </DialogHeader>
          <DialogBody className="grid grid-cols-1 gap-4 pb-5 [&>*]:min-w-0">
            <Field label="From" htmlFor="tr-from" required>
              <Select
                value={sourceKey(fromSrc)}
                onValueChange={(k) => {
                  const a = accounts.find((x) => x.key === k);
                  if (!a) return;
                  form.setValue("fromType", a.sourceType, { shouldDirty: true });
                  form.setValue("fromBank", a.bankName, { shouldDirty: true, shouldValidate: form.formState.isSubmitted });
                }}
              >
                <SelectTrigger id="tr-from">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {accounts.map((a) => (
                    <SelectItem key={a.key} value={a.key}>
                      <span className="flex w-full items-center gap-2">
                        <SourceIcon source={a} className="h-4 w-4 text-muted-foreground" />
                        {a.label}
                        <span className="ml-2 text-xs text-muted-foreground tabular">{money(a.balance)}</span>
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            <div className="-my-2 flex h-7 justify-center text-muted-foreground">
              {form.formState.isSubmitting ? (
                <span
                  className="flex animate-fade-in items-center gap-2 rounded-full border border-primary/40 bg-primary/10 py-1 pl-2 pr-3 text-xs font-medium text-primary"
                  role="status"
                >
                  <span className="relative h-4 w-4 overflow-hidden" aria-hidden>
                    {[0, 0.3, 0.6].map((d) => (
                      <ArrowDown
                        key={d}
                        className="absolute inset-0 h-4 w-4 animate-transfer-flow motion-reduce:animate-none"
                        style={{ animationDelay: `${d}s` }}
                      />
                    ))}
                  </span>
                  Moving {n > 0 ? money(n) : "money"}…
                </span>
              ) : (
                <span className="flex h-7 w-7 items-center justify-center rounded-full border bg-background" aria-hidden>
                  <ArrowDown className="h-4 w-4" />
                </span>
              )}
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium">
                To <span className="text-destructive">*</span>
              </p>
              <SourcePicker
                idPrefix="tr-to"
                value={{ sourceType: toType === "BANK" ? "BANK" : "CASH", bankName: toBank ?? null }}
                onChange={(v) => {
                  form.setValue("toType", v.sourceType, { shouldDirty: true });
                  form.setValue("toBank", v.bankName ?? "", { shouldDirty: true, shouldValidate: form.formState.isSubmitted });
                }}
              />
              {err.toBank && <p className="text-xs text-destructive">{err.toBank.message}</p>}
            </div>

            <div className="grid grid-cols-2 gap-3 [&>*]:min-w-0">
              <Field label="Amount" htmlFor="tr-amount" error={err.amount?.message} required>
                <MoneyInput id="tr-amount" currencySymbol={currency.symbol} placeholder="0.00" aria-invalid={!!err.amount} {...form.register("amount")} />
              </Field>
              <Field label="Date" htmlFor="tr-date" error={err.date?.message} required>
                <Controller control={form.control} name="date" render={({ field }) => <DateField id="tr-date" min={from} max={todayKey()} invalid={!!err.date} value={String(field.value ?? "")} onChange={field.onChange} />} />
              </Field>
            </div>

            {tooMuch ? (
              <p className="-mt-1 flex gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs" role="alert">
                <AlertTriangle className="h-4 w-4 shrink-0 text-warning" />
                <span>
                  {sourceLabel(fromSrc)} has only <span className="font-medium tabular">{money(Math.max(0, available))}</span> left. You can still move it, but{" "}
                  {sourceLabel(fromSrc)} will go below zero.
                </span>
              </p>
            ) : (
              <p className="-mt-1 rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground" aria-live="polite">
                {sourceLabel(fromSrc)} has <span className="font-medium text-foreground tabular">{money(available)}</span>
                {n > 0 && (
                  <>
                    {" "}
                    → <span className="font-medium text-foreground tabular">{money(available - n)}</span> after; {sourceLabel(toSrc)} gets{" "}
                    <span className="font-medium text-foreground tabular">{money(n)}</span>
                  </>
                )}
                .
              </p>
            )}

            <Field label="Note" htmlFor="tr-note" error={err.note?.message}>
              <Textarea id="tr-note" rows={2} placeholder="Optional, e.g. ATM withdrawal" maxLength={500} {...form.register("note")} />
            </Field>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={form.formState.isSubmitting} onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={form.formState.isSubmitting}>
              Transfer
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
