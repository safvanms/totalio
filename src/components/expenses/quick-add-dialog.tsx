"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Plus, Trash2, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/overlays";
import { Field, Input } from "@/components/ui/primitives";
import { CategorySelect } from "@/components/shared/pickers";
import { useCategories, useCreateExpenses } from "@/hooks/use-data";
import { useFormat } from "@/hooks/use-settings";
import { errorMessage } from "@/lib/api-client";
import { formatDateKey, todayKey, retentionCutoffKey } from "@/lib/dates";
import { sumMoney } from "@/lib/money";
import { cn, uid } from "@/lib/utils";
import { expenseInputSchema } from "@/lib/validation";
import { useDialogs } from "@/stores/dialog-store";
import { SourceSelect, useMoneySources, useShowSourceSelect } from "@/components/cash/source-fields";
import type { MoneySource } from "@/lib/sources";
import { useTerms } from "@/hooks/use-terms";
import { BillScan, matchCategory, type BillFillOptions } from "@/components/expenses/bill-scan";
import type { BillScanResult } from "@/lib/bill-scan-types";

interface Row {
  key: string;
  particular: string;
  amount: string;
  expenseDate: string;
}
type RowErrors = Partial<Record<"particular" | "amount" | "expenseDate", string>>;

const blank = (date = todayKey()): Row => ({ key: uid("r"), particular: "", amount: "", expenseDate: date });
/** Phones start with 2 rows (less scrolling in the sheet), bigger screens with 3. */
const startRows = () => (typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches ? 2 : 3);

/**
 * Spreadsheet-like multi-row entry: type a particular, Tab to amount, Enter
 * adds the next row. All rows are validated and saved in one transaction.
 */
export function QuickAddDialog() {
  const { quickAdd, closeQuickAdd } = useDialogs();
  const { data: categories = [] } = useCategories();
  const normal = useMemo(() => categories.filter((c) => c.type === "NORMAL"), [categories]);
  const t = useTerms();
  const create = useCreateExpenses();
  const { currency, money } = useFormat();

  const [categoryId, setCategoryId] = useState<string>("");
  const sources = useMoneySources();
  const showSource = useShowSourceSelect();
  const [source, setSource] = useState<MoneySource>(sources.fallback);
  const [rows, setRows] = useState<Row[]>([blank()]);
  const [errors, setErrors] = useState<Record<string, RowErrors>>({});
  const [formError, setFormError] = useState<string | null>(null);
  /** Rows the last bill filled, so switching "Full amount" / "Each item" replaces them. */
  const billRows = useRef<string[]>([]);

  useEffect(() => {
    if (!quickAdd.open) return;
    setCategoryId(quickAdd.categoryId ?? normal[0]?.id ?? "");
    setSource({ sourceType: sources.fallback.sourceType, bankName: sources.fallback.bankName });
    setRows(Array.from({ length: startRows() }, () => blank()));
    setErrors({});
    setFormError(null);
    billRows.current = [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quickAdd.open]);

  const filled = rows.filter((r) => r.particular.trim() || r.amount.trim());
  const total = sumMoney(filled.map((r) => Number(r.amount) || 0));

  const update = (key: string, patch: Partial<Row>) => {
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: {} }));
  };

  const addRow = (focus = true) => {
    const last = rows[rows.length - 1];
    const r = blank(last?.expenseDate);
    setRows((rs) => [...rs, r]);
    if (focus) setTimeout(() => document.getElementById(`qa-${r.key}-particular`)?.focus(), 0);
  };

  const removeRow = (key: string) => setRows((rs) => (rs.length === 1 ? [blank()] : rs.filter((r) => r.key !== key)));

  const onKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (idx === rows.length - 1) addRow();
      else document.getElementById(`qa-${rows[idx + 1].key}-particular`)?.focus();
    }
  };

  /**
   * A bill was read: one row for the whole bill, or one row per item. The rows go into the
   * empty rows first (then new ones); switching mode swaps the rows this bill filled.
   */
  const fillFromBill = (r: BillScanResult, { mode, replace }: BillFillOptions): string[] => {
    const notes: string[] = [];
    const dateOk = !!r.date && r.date >= retentionCutoffKey() && r.date <= todayKey();
    const isEmpty = (x: Row) => !x.particular.trim() && !x.amount.trim();

    const mine = replace ? billRows.current : [];
    let list = rows.filter((x) => !mine.includes(x.key));
    const fallbackDate = list.find(isEmpty)?.expenseDate ?? todayKey();
    const date = dateOk ? r.date! : fallbackDate;
    const entries =
      mode === "items"
        ? r.items.filter((i) => i.amount != null).map((i) => ({ particular: i.name.slice(0, 120), amount: String(i.amount), expenseDate: date }))
        : [{ particular: (r.title || r.merchant || "").slice(0, 120), amount: r.total != null ? String(r.total) : "", expenseDate: date }];
    const fresh = entries.map((e) => ({ ...blank(), ...e }));
    billRows.current = fresh.map((x) => x.key);

    // Where they go: where this bill's rows were, else at the first empty row, else at the end.
    let at = replace ? rows.findIndex((x) => mine.includes(x.key)) : -1;
    if (at < 0) at = list.findIndex(isEmpty);
    if (at < 0) at = list.length;
    // Use up empty rows from that point on, so the list doesn't grow with blanks.
    let reuse = fresh.length;
    list = list.filter((x, i) => !(i >= at && isEmpty(x) && reuse-- > 0));
    list.splice(Math.min(at, list.length), 0, ...fresh);
    setRows(list);
    setErrors({});

    // The category is shared by every row: only pick one from the bill when nothing else is entered yet.
    const others = list.filter((x) => !isEmpty(x) && !billRows.current.includes(x.key));
    const cat = matchCategory(r, normal);
    if (!others.length && cat) setCategoryId(cat.id);
    else if (cat && cat.id !== categoryId) notes.push(`This bill looks like ${cat.name}. All rows here are saved under one ${t.category}.`);
    else if (!cat && !categoryId) notes.push(`Choose a ${t.category}: we couldn't tell which one fits${r.categoryHint ? ` (looks like ${r.categoryHint})` : ""}.`);

    if (mode === "items") {
      const sum = sumMoney(entries.map((e) => Number(e.amount) || 0));
      if (r.total != null && Math.abs(sum - r.total) >= 0.01)
        notes.push(`The items add up to ${money(sum)}, the bill total is ${money(r.total)} (tax, charges or discounts). Adjust a row if needed.`);
      notes.push("Check the item names: small print is often misread.");
    } else if (r.total == null) notes.push("We couldn't read the total. Please enter the amount.");
    if (r.currency && r.currency !== currency.code) notes.push(`The bill is in ${r.currency}, your amounts are in ${currency.code}. Convert the amount if needed.`);
    if (r.date && !dateOk) notes.push(`The bill is dated ${formatDateKey(r.date, "dd MMM yyyy")}, outside the dates you can add, so another date is used.`);
    else if (!r.date) notes.push("No date found on the bill. Please check the date.");
    if (r.problem && (mode === "total" || /item/i.test(r.problem))) notes.push(r.problem);
    if (r.confidence === "low" && !r.problem) notes.push("Parts of the bill were hard to read. Please check the amount and date.");
    return notes;
  };

  const save = async () => {
    setFormError(null);
    if (!categoryId) return setFormError(`Choose a ${t.category} for these expenses.`);
    if (!filled.length) return setFormError("Fill in at least one row.");
    const nextErrors: Record<string, RowErrors> = {};
    const payload = [];
    for (const r of filled) {
      const parsed = expenseInputSchema.safeParse({ categoryId, particular: r.particular, amount: r.amount, expenseDate: r.expenseDate, ...source });
      if (!parsed.success) {
        const fe = parsed.error.flatten().fieldErrors;
        nextErrors[r.key] = { particular: fe.particular?.[0], amount: fe.amount?.[0], expenseDate: fe.expenseDate?.[0] };
      } else payload.push(parsed.data);
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return setFormError("Fix the highlighted rows.");
    try {
      await create.mutateAsync(payload);
      closeQuickAdd();
    } catch (e) {
      setFormError(errorMessage(e));
    }
  };

  return (
    <Dialog open={quickAdd.open} onOpenChange={(o) => !o && closeQuickAdd()}>
      <DialogContent size="xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Zap className="h-5 w-5 text-primary" /> Add expenses
          </DialogTitle>
          <DialogDescription>Enter several expenses at once. Press Enter to jump to a new row.</DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4 pb-4">
          {/* key: a fresh scanner each time the dialog opens */}
          <BillScan key={String(quickAdd.open)} onResult={fillFromBill} allowItems />
          <div className="grid gap-3 sm:grid-cols-2 [&>*]:min-w-0">
            <Field label={t.Category} required>
              <CategorySelect categories={normal} value={categoryId || null} onChange={setCategoryId} invalid={!categoryId && !!formError} />
            </Field>
            {showSource && (
              <Field label="Paid from" htmlFor="qa-source">
                <SourceSelect id="qa-source" value={source} onChange={setSource} />
              </Field>
            )}
          </div>

          <div className="rounded-xl border">
            <div className="hidden grid-cols-[minmax(0,1fr)_9rem_10rem_2.5rem] gap-2 border-b bg-muted/50 px-3 py-2 text-xs font-medium uppercase tracking-wide text-muted-foreground md:grid">
              <span>Particular</span>
              <span>Amount</span>
              <span>Date</span>
              <span className="sr-only">Remove</span>
            </div>
            <ul className="divide-y">
              {rows.map((r, idx) => {
                const e = errors[r.key] ?? {};
                return (
                  <li key={r.key} className="grid grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] gap-2 p-3 [&>*]:min-w-0 md:grid-cols-[minmax(0,1fr)_9rem_10rem_2.5rem] md:items-start md:py-2">
                    {/* Phones: delete sits beside the particular so amount + date get half the row each. */}
                    <div className="col-span-2 flex items-start gap-2 md:col-span-1 md:block">
                      <div className="min-w-0 flex-1">
                        <label className="sr-only" htmlFor={`qa-${r.key}-particular`}>
                          Particular
                        </label>
                        <Input
                          id={`qa-${r.key}-particular`}
                          placeholder={`Add expense name ${idx + 1}`}
                          value={r.particular}
                          maxLength={120}
                          aria-invalid={!!e.particular}
                          onChange={(ev) => update(r.key, { particular: ev.target.value })}
                          onKeyDown={(ev) => onKeyDown(ev, idx)}
                        />
                        {e.particular && <p className="mt-1 text-xs text-destructive">{e.particular}</p>}
                      </div>
                      <Button type="button" variant="ghost" size="icon" className="shrink-0 text-muted-foreground hover:text-destructive md:hidden" onClick={() => removeRow(r.key)} aria-label="Remove row">
                        <Trash2 />
                      </Button>
                    </div>
                    <div>
                      <div className="relative">
                        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">{currency.symbol}</span>
                        <Input
                          aria-label="Amount"
                          inputMode="decimal"
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="0"
                          className="tabular pl-9"
                          value={r.amount}
                          aria-invalid={!!e.amount}
                          onChange={(ev) => update(r.key, { amount: ev.target.value })}
                          onKeyDown={(ev) => onKeyDown(ev, idx)}
                        />
                      </div>
                      {e.amount && <p className="mt-1 text-xs text-destructive">{e.amount}</p>}
                    </div>
                    <div>
                      <Input
                        aria-label="Date"
                        type="date" min={retentionCutoffKey()} max={todayKey()}
                        value={r.expenseDate}
                        aria-invalid={!!e.expenseDate}
                        onChange={(ev) => update(r.key, { expenseDate: ev.target.value })}
                      />
                      {e.expenseDate && <p className="mt-1 text-xs text-destructive">{e.expenseDate}</p>}
                    </div>
                    <Button type="button" variant="ghost" size="icon" className="hidden text-muted-foreground hover:text-destructive md:inline-flex" onClick={() => removeRow(r.key)} aria-label="Remove row">
                      <Trash2 />
                    </Button>
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t bg-muted/30 px-3 py-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => addRow()}>
                <Plus /> Add item
              </Button>
              <p className="text-sm text-muted-foreground">
                {filled.length} {filled.length === 1 ? "entry" : "entries"} ·{" "}
                <span className="tabular font-semibold text-foreground">{money(total)}</span>
              </p>
            </div>
          </div>
          {formError && (
            <p role="alert" className={cn("rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive")}>
              {formError}
            </p>
          )}
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={closeQuickAdd}>
            Cancel
          </Button>
          <Button type="button" onClick={save} loading={create.isPending}>
            Save {filled.length > 0 ? filled.length : ""} {filled.length === 1 ? "expense" : "expenses"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
