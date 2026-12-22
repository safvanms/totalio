"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Plus, Split, Tag, Trash2, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/overlays";
import { Field, Input, Switch } from "@/components/ui/primitives";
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
import { ExpenseDateInput } from "@/components/expenses/expense-form-dialog";
import { useFundsCheck } from "@/components/cash/funds-warning";
import { SplitPanel, emptySplit, splitResult, type SplitState } from "@/components/expenses/split-expense";
// Voice input is turned off for now (not reliable enough). Uncomment this, voiceProps and <VoiceAdd> below to bring it back.
// import { VoiceAdd } from "@/components/expenses/voice-add";
import { findKind } from "@/lib/bill-parse";
import type { SpokenResult } from "@/lib/voice-parse";

/** A blank bill, so a spoken name can be matched to a category the way a bill's words are. */
const EMPTY_BILL: BillScanResult = {
  isBill: true,
  merchant: null,
  title: "",
  total: null,
  currency: null,
  date: null,
  billNumber: null,
  category: null,
  categoryHint: "",
  items: [],
  confidence: "high",
  problem: null,
};

interface Row {
  key: string;
  particular: string;
  amount: string;
  expenseDate: string;
}
type RowErrors = Partial<Record<"particular" | "amount" | "expenseDate", string>>;

const blank = (date = todayKey()): Row => ({ key: uid("r"), particular: "", amount: "", expenseDate: date });
/** Phones start with 2 rows (less scrolling in the sheet), bigger screens with 3. */
/** One row when the dialog opens; Enter or "Add item" adds more. */
const START_ROWS = 1;

/**
 * Spreadsheet-like multi-row entry: type a particular, Tab to amount, Enter
 * adds the next row. All rows are validated and saved in one transaction.
 */
export function QuickAddDialog() {
  const { quickAdd, closeQuickAdd, openCategory } = useDialogs();
  const { data: categories = [] } = useCategories();
  const normal = useMemo(() => categories.filter((c) => c.type === "NORMAL"), [categories]);
  const t = useTerms();
  const create = useCreateExpenses();
  const { currency, money } = useFormat();
  const confirmFunds = useFundsCheck();

  const [categoryId, setCategoryId] = useState<string>("");
  const sources = useMoneySources();
  const showSource = useShowSourceSelect();
  const [source, setSource] = useState<MoneySource>(sources.fallback);
  const [rows, setRows] = useState<Row[]>([blank()]);
  const [errors, setErrors] = useState<Record<string, RowErrors>>({});
  const [formError, setFormError] = useState<string | null>(null);
  /** Rows the last bill filled, so switching "Full amount" / "Each item" replaces them. */
  const billRows = useRef<string[]>([]);
  /** Split mode: one amount shared between several categories (null = normal rows). */
  const [split, setSplit] = useState<SplitState | null>(null);
  const [one, setOne] = useState<Omit<Row, "key">>({ particular: "", amount: "", expenseDate: todayKey() });
  const [oneErrors, setOneErrors] = useState<RowErrors>({});
  const lastBill = useRef<BillScanResult | null>(null);
  const splitTotal = Number(one.amount) || 0;
  const splitCheck = split ? splitResult(split, splitTotal) : null;
  const canSplit = normal.length >= 1;
  /** Height of the pinned total, so the split method can pin just under it. */
  const totalRef = useRef<HTMLDivElement>(null);
  const [totalH, setTotalH] = useState(0);
  useEffect(() => {
    const el = totalRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setTotalH(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, [split !== null]);

  useEffect(() => {
    if (!quickAdd.open) return;
    setCategoryId(quickAdd.categoryId ?? normal[0]?.id ?? "");
    setSource({ sourceType: sources.fallback.sourceType, bankName: sources.fallback.bankName });
    setRows(Array.from({ length: START_ROWS }, () => blank()));
    setErrors({});
    setFormError(null);
    billRows.current = [];
    setSplit(null);
    setOne({ particular: "", amount: "", expenseDate: todayKey() });
    setOneErrors({});
    lastBill.current = null;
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
  const fillFromBill = (r: BillScanResult, opts: BillFillOptions): string[] => {
    lastBill.current = r;
    return split ? fillSplitFromBill(r, opts) : fillRowsFromBill(r, opts);
  };

  /** Split mode: the bill's total is the amount to share (its items can't be split one by one). */
  const fillSplitFromBill = (r: BillScanResult, { replace }: BillFillOptions): string[] => {
    const notes: string[] = [];
    const dateOk = !!r.date && r.date >= retentionCutoffKey() && r.date <= todayKey();
    setOne((o) => ({
      // Another bill replaces the last one's details, rather than keeping them where it has none.
      particular: (r.title || r.merchant || (replace ? "" : o.particular)).slice(0, 120),
      amount: r.total != null ? String(r.total) : replace ? "" : o.amount,
      expenseDate: dateOk ? r.date! : o.expenseDate,
    }));
    setOneErrors({});
    const cat = matchCategory(r, normal);
    if (cat && split && !split.ids.includes(cat.id)) setSplit({ ...split, ids: [...split.ids, cat.id] });
    if (r.total == null) notes.push("We couldn't read the total. Please enter the amount.");
    if (r.currency && r.currency !== currency.code) notes.push(`The bill is in ${r.currency}, your amounts are in ${currency.code}. Convert the amount if needed.`);
    if (r.date && !dateOk) notes.push(`The bill is dated ${formatDateKey(r.date, "dd MMM yyyy")}, outside the dates you can add, so another date is used.`);
    else if (!r.date) notes.push("No date found on the bill. Please check the date.");
    if (r.confidence === "low") notes.push("Parts of the bill were hard to read. Please check the amount and date.");
    return notes;
  };

  const fillRowsFromBill = (r: BillScanResult, { mode, replace }: BillFillOptions): string[] => {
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

  /**
   * Speech was turned into rows: they go into the empty rows first, then new ones. A spoken
   * category or account is used for all rows (they share one here).
   */
  const fillFromVoice = (r: SpokenResult): string[] => {
    const notes: string[] = [];
    const cutoff = retentionCutoffKey();
    const fixDate = (d: string) => (d >= cutoff && d <= todayKey() ? d : null);
    if (r.entries.some((e) => !fixDate(e.date))) notes.push("A date you said is outside the dates you can add, so today is used instead.");
    const spokenCat = r.category ? normal.find((c) => c.name === r.category) : undefined;
    const guessCat = (name: string) => matchCategory({ ...EMPTY_BILL, title: name, categoryHint: findKind(name) }, normal);

    if (r.source) {
      const known = sources.options.find((o) => o.sourceType === r.source!.sourceType && (o.bankName ?? null) === (r.source!.bankName ?? null));
      if (known) setSource({ sourceType: known.sourceType, bankName: known.bankName });
      else if (r.source.sourceType === "CASH") setSource({ sourceType: "CASH", bankName: null });
      if (r.mixedSources) notes.push(`All rows here are paid from one account, so ${r.source.bankName ?? "cash"} is used. Add the others separately.`);
    }

    if (split) {
      const first = r.entries[0];
      setOne((o) => ({
        particular: first.particular || o.particular,
        amount: first.amount != null ? String(first.amount) : o.amount,
        expenseDate: fixDate(first.date) ?? o.expenseDate,
      }));
      setOneErrors({});
      if (r.entries.length > 1) notes.push("A split is one amount, so only the first expense you said was used.");
      if (spokenCat && !split.ids.includes(spokenCat.id)) setSplit({ ...split, ids: [...split.ids, spokenCat.id] });
      if (first.amount == null) notes.push("We didn't hear an amount. Please enter it.");
      return notes;
    }

    const isEmpty = (x: Row) => !x.particular.trim() && !x.amount.trim();
    const hadOthers = rows.some((x) => !isEmpty(x));
    const fresh = r.entries.map((e) => ({
      ...blank(),
      particular: e.particular || (spokenCat?.name ?? ""),
      amount: e.amount != null ? String(e.amount) : "",
      expenseDate: fixDate(e.date) ?? todayKey(),
    }));
    let list = [...rows];
    for (const f of fresh) {
      const at = list.findIndex(isEmpty);
      if (at >= 0) list[at] = f;
      else list = [...list, f];
    }
    setRows(list);
    setErrors({});

    const cat = spokenCat ?? (fresh[0]?.particular ? guessCat(fresh[0].particular) : null);
    if (spokenCat && r.mixedCategories)
      notes.push(`All rows here are saved under one ${t.category}, so ${spokenCat.name} is used. Add the others separately.`);
    // A category said out loud wins over the one already picked.
    if (spokenCat) {
      if (hadOthers && categoryId && categoryId !== spokenCat.id) notes.push(`The rows you'd already filled in are now under ${spokenCat.name} too.`);
      setCategoryId(spokenCat.id);
    }
    else if (cat && (!hadOthers || !categoryId)) setCategoryId(cat.id);
    else if (cat && cat.id !== categoryId) notes.push(`This sounds like ${cat.name}. All rows here are saved under one ${t.category}.`);
    else if (!cat && !categoryId) notes.push(`Choose a ${t.category} for these expenses.`);
    if (fresh.some((f) => !f.amount)) notes.push("We didn't hear an amount for every row. Please fill in the empty ones.");
    if (fresh.some((f) => !f.particular)) notes.push("Add a name for the rows without one.");
    return notes;
  };

  const toggleSplit = (on: boolean) => {
    setFormError(null);
    if (!on) return setSplit(null);
    setSplit(emptySplit());
    // Start from the bill's total if one was read, else from the first row typed.
    const b = lastBill.current;
    const first = filled[0];
    if (b && b.total != null) setOne({ particular: (b.title || b.merchant || "").slice(0, 120), amount: String(b.total), expenseDate: b.date && b.date >= retentionCutoffKey() && b.date <= todayKey() ? b.date : todayKey() });
    else if (first) setOne({ particular: first.particular, amount: first.amount, expenseDate: first.expenseDate });
    setTimeout(() => document.getElementById("qa-split-amount")?.focus(), 0);
  };

  const saveSplit = async () => {
    if (!split || !splitCheck) return;
    setFormError(null);
    const base = expenseInputSchema.safeParse({ categoryId: split.ids[0] ?? "x", particular: one.particular, amount: one.amount, expenseDate: one.expenseDate, ...source });
    if (!base.success) {
      const fe = base.error.flatten().fieldErrors;
      setOneErrors({ particular: fe.particular?.[0], amount: fe.amount?.[0], expenseDate: fe.expenseDate?.[0] });
      return setFormError("Fix the highlighted fields.");
    }
    setOneErrors({});
    if (!splitCheck.ready) return setFormError(`Pick 2 or more ${t.categories} and make the amounts add up to the total.`);
    const names = split.ids.map((id) => normal.find((c) => c.id === id)?.name ?? "").join(", ");
    const notes = `Split of ${money(base.data.amount)} between ${names}`.slice(0, 1000);
    if (!(await confirmFunds([base.data]))) return;
    try {
      await create.mutateAsync(split.ids.map((id, i) => ({ ...base.data, categoryId: id, amount: splitCheck.amounts[i], notes })));
      closeQuickAdd();
    } catch (e) {
      setFormError(errorMessage(e));
    }
  };

  const save = async () => {
    if (split) return saveSplit();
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
    if (!(await confirmFunds(payload))) return;
    try {
      await create.mutateAsync(payload);
      closeQuickAdd();
    } catch (e) {
      setFormError(errorMessage(e));
    }
  };

  //   const voiceProps = {
  //     onResult: fillFromVoice,
  //     categories: normal.map((c) => c.name),
  //     banks: sources.options.filter((o) => o.sourceType === "BANK" && o.bankName).map((o) => o.bankName!),
  //   };

  return (
    <Dialog open={quickAdd.open} onOpenChange={(o) => !o && closeQuickAdd()}>
      <DialogContent size="xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Zap className="h-5 w-5 text-primary" /> Add expenses
          </DialogTitle>
          <DialogDescription className="sr-only">Add one or more expenses</DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4 pb-4">
          {/* key: a fresh scanner each time the dialog opens */}
          <BillScan key={String(quickAdd.open)} onResult={fillFromBill} allowItems={!split} />
          {canSplit && (
            <label htmlFor="qa-split" className="flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2">
              <Split className="h-4 w-4 shrink-0 text-primary" />
              <span className="min-w-0 flex-1 text-sm font-medium">Split between {t.categories}</span>
              <Switch id="qa-split" checked={!!split} onCheckedChange={toggleSplit} />
            </label>
          )}
          {split ? (
            <>
              {/* The total, big and centred, pinned under the header while the rest scrolls behind it. */}
              <div ref={totalRef} className="sticky -top-2 z-20 -mx-5 bg-card px-5 pb-3 pt-2 text-center sm:-mx-6 sm:px-6">
                <label htmlFor="qa-split-amount" className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Total amount <span className="text-destructive">*</span>
                </label>
                <div
                  className={cn(
                    "mt-1.5 flex h-16 cursor-text items-center justify-center gap-1 rounded-xl border bg-background px-4 transition-shadow focus-within:border-primary focus-within:ring-2 focus-within:ring-ring/30",
                    oneErrors.amount && "border-destructive",
                  )}
                  onClick={() => document.getElementById("qa-split-amount")?.focus()}
                >
                  <span className="text-2xl font-medium text-muted-foreground">{currency.symbol}</span>
                  <input
                    id="qa-split-amount"
                    inputMode="decimal"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0"
                    aria-invalid={!!oneErrors.amount}
                    value={one.amount}
                    onChange={(e) => setOne({ ...one, amount: e.target.value })}
                    style={{ width: `${Math.max(1, one.amount.length || 1) + 0.5}ch` }}
                    className="tabular max-w-full bg-transparent text-3xl font-semibold outline-none placeholder:text-muted-foreground/50 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  />
                </div>
                {oneErrors.amount && <p className="mt-1 text-xs text-destructive">{oneErrors.amount}</p>}
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] gap-3 [&>*]:min-w-0">
                <Field label="Date" htmlFor="qa-split-date" error={oneErrors.expenseDate} required>
                  <ExpenseDateInput id="qa-split-date" value={one.expenseDate} invalid={!!oneErrors.expenseDate} onChange={(v) => setOne({ ...one, expenseDate: v })} />
                </Field>
                <Field label="Particular" htmlFor="qa-split-particular" error={oneErrors.particular} required>
                  <Input id="qa-split-particular" placeholder="e.g. Dinner" maxLength={120} value={one.particular} aria-invalid={!!oneErrors.particular} onChange={(e) => setOne({ ...one, particular: e.target.value })} />
                </Field>
              </div>
              <SplitPanel categories={normal} value={split} onChange={setSplit} total={splitTotal} currencySymbol={currency.symbol} money={money} term={{ one: t.category, many: t.categories }} onCreate={() => openCategory({ type: "NORMAL", onCreated: (c) => setSplit((sp) => (sp && !sp.ids.includes(c.id) ? { ...sp, ids: [...sp.ids, c.id] } : sp)) })} stickyTop={Math.max(0, totalH - 8)} />
              {showSource && (
                <Field label="Paid from" htmlFor="qa-source">
                  <SourceSelect id="qa-source" value={source} onChange={setSource} />
                </Field>
              )}
            </>
          ) : (
          <>
          <div className="grid gap-3 sm:grid-cols-2 [&>*]:min-w-0">
            <Field label={t.Category} required>
              <div className="flex gap-2">
                <CategorySelect categories={normal} value={categoryId || null} onChange={setCategoryId} invalid={!categoryId && !!formError} className="min-w-0 flex-1 max-md:h-11 max-md:rounded-xl" />
                {/* Opens over this dialog: what's typed here stays, and the new one is selected once created. */}
                <Button
                  type="button"
                  variant="outline"
                  className="shrink-0 px-3 text-primary hover:text-primary max-md:h-11 max-md:rounded-xl"
                  title={`New ${t.category}`}
                  onClick={() =>
                    openCategory({
                      type: "NORMAL",
                      onCreated: (c) => {
                        setCategoryId(c.id);
                        setFormError(null);
                      },
                    })
                  }
                >
                  <Plus /> New {t.Category}
                </Button>
              </div>
            </Field>
            {showSource && (
              <Field label="Paid from" htmlFor="qa-source">
                <SourceSelect id="qa-source" value={source} onChange={setSource} />
              </Field>
            )}
          </div>

          <div className="md:rounded-xl md:border">
            <div className="hidden grid-cols-[minmax(0,1fr)_9rem_10rem_2.5rem] gap-2 border-b bg-muted/50 px-3 py-2 text-xs font-medium uppercase tracking-wide text-muted-foreground md:grid">
              <span>Particular</span>
              <span>Amount</span>
              <span>Date</span>
              <span className="sr-only">Remove</span>
            </div>
            <ul className="space-y-3 md:space-y-0 md:divide-y">
              {rows.map((r, idx) => {
                const e = errors[r.key] ?? {};
                return (
                  <li key={r.key} className="grid grid-cols-2 gap-2 rounded-2xl border bg-card px-3 pb-3 pt-1.5 [&>*]:min-w-0 md:grid-cols-[minmax(0,1fr)_9rem_10rem_2.5rem] md:items-start md:rounded-none md:border-0 md:bg-transparent md:p-3 md:py-2">
                    {/* Phones: the card's top line, with delete on the right. */}
                    <div className="col-span-2 flex items-center justify-between md:hidden">
                      <span className="text-xs font-medium text-muted-foreground">{rows.length > 1 ? `Expense ${idx + 1}` : "Expense"}</span>
                      <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive" onClick={() => removeRow(r.key)} aria-label="Remove row">
                        <Trash2 />
                      </Button>
                    </div>
                    {/* The name: last on phones (under amount and date), first column of the table. */}
                    <div className="order-last col-span-2 md:order-none md:col-span-1">
                      <label className="sr-only" htmlFor={`qa-${r.key}-particular`}>
                        Particular
                      </label>
                      <div className="relative">
                        <Tag className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-primary md:hidden" />
                        <Input
                          id={`qa-${r.key}-particular`}
                          placeholder={rows.length > 1 ? `Expense name ${idx + 1}` : "Expense name"}
                          className="max-md:h-11 max-md:rounded-xl max-md:pl-9"
                          value={r.particular}
                          maxLength={120}
                          aria-invalid={!!e.particular}
                          onChange={(ev) => update(r.key, { particular: ev.target.value })}
                          onKeyDown={(ev) => onKeyDown(ev, idx)}
                        />
                      </div>
                      {e.particular && <p className="mt-1 text-xs text-destructive">{e.particular}</p>}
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
                          placeholder="Amount"
                          className="tabular pl-9 font-semibold text-destructive placeholder:font-normal max-md:h-11 max-md:rounded-xl"
                          value={r.amount}
                          aria-invalid={!!e.amount}
                          onChange={(ev) => update(r.key, { amount: ev.target.value })}
                          onKeyDown={(ev) => onKeyDown(ev, idx)}
                        />
                      </div>
                      {e.amount && <p className="mt-1 text-xs text-destructive">{e.amount}</p>}
                    </div>
                    <div>
                      <ExpenseDateInput
                        aria-label="Date"
                        chevron
                        triggerClassName="max-md:h-11 max-md:rounded-xl"
                        value={r.expenseDate}
                        invalid={!!e.expenseDate}
                        onChange={(v) => update(r.key, { expenseDate: v })}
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
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 md:mt-0 md:border-t md:bg-muted/30 md:px-3 md:py-2">
              <Button type="button" variant="ghost" size="sm" className="text-primary hover:text-primary max-md:rounded-xl max-md:border" onClick={() => addRow()}>
                <Plus /> Add item
              </Button>
              <p className="text-sm text-muted-foreground">
                {filled.length} {filled.length === 1 ? "entry" : "entries"} ·{" "}
                <span className="tabular font-semibold text-destructive">{money(total)}</span>
              </p>
            </div>
          </div>
          </>
          )}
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
          {split ? (
            <Button type="button" onClick={save} loading={create.isPending} disabled={!splitCheck?.ready}>
              <Split /> Add split expense
            </Button>
          ) : (
            <Button type="button" onClick={save} loading={create.isPending}>
              Save {filled.length > 0 ? filled.length : ""} {filled.length === 1 ? "expense" : "expenses"}
            </Button>
          )}
          {/* Voice input, turned off for now: right of Save on phones, left side on bigger screens. */}
          {/* <VoiceAdd key={`voice-bar-${quickAdd.open}`} {...voiceProps} /> */}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
