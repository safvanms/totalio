import * as React from "react";
import { Pressable, TextInput, View } from "react-native";
import { Plus, Split, Tag, Trash2, Zap } from "lucide-react-native";
import { Button, Dialog, Field, Icon, Input, Switch, Text } from "~/components/ui";
import { useCategories, useCreateExpenses } from "~/hooks/use-data";
import { useFormat } from "~/hooks/use-settings";
import { useTerms } from "~/hooks/use-terms";
import { errorMessage } from "~/lib/api";
import { cn } from "~/lib/utils";
import { useTheme } from "~/lib/theme";
import { BigAmountInput } from "~/features/cash/kit";
import { useDialogs } from "~/stores/dialog-store";
import { findKind } from "@/lib/bill-parse";
import { formatDateKey, retentionCutoffKey, todayKey } from "@/lib/dates";
import { sumMoney } from "@/lib/money";
import { uid } from "@/lib/utils";
import { expenseInputSchema } from "@/lib/validation";
import type { BillScanResult } from "@/lib/bill-scan-types";
import type { MoneySource } from "@/lib/sources";
import type { SpokenResult } from "@/lib/voice-parse";
import { BillScan, matchCategory, type BillFillOptions } from "./bill-scan";
import { CategorySelect, cleanAmount, ExpenseDateInput, FormAlert, IconInput, MoneyInput, SourceSelect, useMoneySources, useShowSourceSelect } from "./parts";
import { SplitPanel, emptySplit, splitResult, type SplitState } from "./split-expense";
import { VOICE_INPUT_ENABLED, VoiceAdd } from "./voice-add";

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
/** One row when the sheet opens; "next" on the keyboard or "Add item" adds more. */
const START_ROWS = 1;

type InputRef = React.ComponentRef<typeof TextInput>;

/**
 * Spreadsheet-like multi-row entry (the website's QuickAddDialog): type a particular,
 * "next" to the amount, "next" again adds a row. All rows are saved in one go.
 */
export function QuickAddDialog() {
  const { quickAdd, closeQuickAdd, openCategory } = useDialogs();
  const { data: categories = [] } = useCategories();
  const normal = React.useMemo(() => categories.filter((c) => c.type === "NORMAL"), [categories]);
  const t = useTerms();
  const create = useCreateExpenses();
  const { currency, money } = useFormat();
  const { colors } = useTheme();

  const [categoryId, setCategoryId] = React.useState<string>("");
  const sources = useMoneySources();
  const showSource = useShowSourceSelect();
  const [source, setSource] = React.useState<MoneySource>(sources.fallback);
  const [rows, setRows] = React.useState<Row[]>([blank()]);
  const [errors, setErrors] = React.useState<Record<string, RowErrors>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const billRows = React.useRef<string[]>([]);
  const [split, setSplit] = React.useState<SplitState | null>(null);
  const [one, setOne] = React.useState<Omit<Row, "key">>({ particular: "", amount: "", expenseDate: todayKey() });
  const [oneErrors, setOneErrors] = React.useState<RowErrors>({});
  const lastBill = React.useRef<BillScanResult | null>(null);
  const [openCount, setOpenCount] = React.useState(0);
  const refs = React.useRef(new Map<string, InputRef | null>());
  const splitAmountRef = React.useRef<InputRef>(null);
  const focusKey = React.useRef<string | null>(null);
  const splitTotal = Number(one.amount) || 0;
  const splitCheck = split ? splitResult(split, splitTotal) : null;
  const canSplit = normal.length >= 1;

  React.useEffect(() => {
    if (!quickAdd.open) return;
    setOpenCount((n) => n + 1);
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

  // Focus a newly added row once it is on screen.
  React.useEffect(() => {
    const k = focusKey.current;
    if (!k) return;
    focusKey.current = null;
    setTimeout(() => refs.current.get(`${k}-amount`)?.focus(), 50);
  }, [rows]);

  const filled = rows.filter((r) => r.particular.trim() || r.amount.trim());
  const total = sumMoney(filled.map((r) => Number(r.amount) || 0));

  const update = (key: string, patch: Partial<Row>) => {
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: {} }));
  };

  const addRow = (focus = true) => {
    const last = rows[rows.length - 1];
    const r = blank(last?.expenseDate);
    if (focus) focusKey.current = r.key;
    setRows((rs) => [...rs, r]);
  };

  const removeRow = (key: string) => setRows((rs) => (rs.length === 1 ? [blank()] : rs.filter((r) => r.key !== key)));

  /** "next" on the amount: the next row's particular, or a new row after the last. */
  const nextFrom = (idx: number) => {
    if (idx === rows.length - 1) addRow();
    else refs.current.get(`${rows[idx + 1].key}-amount`)?.focus();
  };

  const fillFromBill = (r: BillScanResult, opts: BillFillOptions): string[] => {
    lastBill.current = r;
    return split ? fillSplitFromBill(r, opts) : fillRowsFromBill(r, opts);
  };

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

    let at = replace ? rows.findIndex((x) => mine.includes(x.key)) : -1;
    if (at < 0) at = list.findIndex(isEmpty);
    if (at < 0) at = list.length;
    let reuse = fresh.length;
    list = list.filter((x, i) => !(i >= at && isEmpty(x) && reuse-- > 0));
    list.splice(Math.min(at, list.length), 0, ...fresh);
    setRows(list);
    setErrors({});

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

  /** Speech turned into rows: into the empty rows first, then new ones. */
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
    if (spokenCat && r.mixedCategories) notes.push(`All rows here are saved under one ${t.category}, so ${spokenCat.name} is used. Add the others separately.`);
    if (spokenCat) {
      if (hadOthers && categoryId && categoryId !== spokenCat.id) notes.push(`The rows you'd already filled in are now under ${spokenCat.name} too.`);
      setCategoryId(spokenCat.id);
    } else if (cat && (!hadOthers || !categoryId)) setCategoryId(cat.id);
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
    const b = lastBill.current;
    const first = filled[0];
    if (b && b.total != null)
      setOne({ particular: (b.title || b.merchant || "").slice(0, 120), amount: String(b.total), expenseDate: b.date && b.date >= retentionCutoffKey() && b.date <= todayKey() ? b.date : todayKey() });
    else if (first) setOne({ particular: first.particular, amount: first.amount, expenseDate: first.expenseDate });
    setTimeout(() => splitAmountRef.current?.focus(), 100);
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
    try {
      await create.mutateAsync(payload);
      closeQuickAdd();
    } catch (e) {
      setFormError(errorMessage(e));
    }
  };

  const title = (
    <View className="flex-row items-center gap-2">
      <Icon as={Zap} size={20} className="text-primary" />
      <Text className="text-lg font-semibold tracking-tight">Add expenses</Text>
    </View>
  );

  return (
    <Dialog
      open={quickAdd.open}
      onOpenChange={(o) => !o && closeQuickAdd()}
      // Sized to the form (no blank space under it), growing as items are added, then scrolling.
      size="lg"
      // No Cancel button and no closing on a stray tap: swipe the sheet down to close it.
      tapToClose={false}
      title={title}
      bodyClassName="pb-4"
      footer={
        <>
          {split ? (
            <Button icon={Split} className="flex-1" onPress={save} loading={create.isPending} disabled={!splitCheck?.ready}>
              Add split expense
            </Button>
          ) : (
            <Button className="flex-1" onPress={save} loading={create.isPending}>
              {`Save ${filled.length > 0 ? filled.length : ""} ${filled.length === 1 ? "expense" : "expenses"}`.replace(/\s+/g, " ")}
            </Button>
          )}
        </>
      }
    >
      <BillScan key={`bill-${openCount}`} onResult={fillFromBill} allowItems={!split} />
      {VOICE_INPUT_ENABLED && (
        <VoiceAdd
          key={`voice-${openCount}`}
          onResult={fillFromVoice}
          categories={normal.map((c) => c.name)}
          banks={sources.options.filter((o) => o.sourceType === "BANK" && o.bankName).map((o) => o.bankName!)}
        />
      )}
      {canSplit && (
        <Pressable onPress={() => toggleSplit(!split)} className="flex-row items-center gap-2 rounded-xl border border-border px-3 py-2" accessibilityRole="switch" accessibilityState={{ checked: !!split }}>
          <Icon as={Split} size={16} className="text-primary" />
          <Text className="min-w-0 flex-1 text-sm font-medium">Split Expense</Text>
          <Switch checked={!!split} onCheckedChange={toggleSplit} accessibilityLabel="Split expense" />
        </Pressable>
      )}

      {split ? (
        <>
          <View className="items-center">
            <Text className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Total amount <Text className="text-xs text-destructive">*</Text>
            </Text>
            <Pressable
              onPress={() => splitAmountRef.current?.focus()}
              className={cn("mt-1.5 h-16 w-full flex-row items-center justify-center gap-1 rounded-xl border border-border bg-background px-4", oneErrors.amount && "border-destructive")}
            >
              <BigAmountInput
                ref={splitAmountRef}
                symbol={currency.symbol}
                size={30}
                weight="font-semibold"
                color={colors.foreground}
                symbolColor={colors.mutedForeground}
                accessibilityLabel="Total amount"
                value={one.amount}
                onChangeText={(v) => setOne({ ...one, amount: cleanAmount(v) })}
                placeholderTextColor="#94a3b880"
              />
            </Pressable>
            {oneErrors.amount ? <Text className="mt-1 text-xs text-destructive">{oneErrors.amount}</Text> : null}
          </View>
          <View className="flex-row gap-3">
            <Field label="Date" error={oneErrors.expenseDate} required className="flex-1">
              <ExpenseDateInput value={one.expenseDate} invalid={!!oneErrors.expenseDate} onChange={(v) => setOne({ ...one, expenseDate: v })} />
            </Field>
            <Field label="Particular" error={oneErrors.particular} required className="flex-[1.35]">
              <Input placeholder="e.g. Dinner" maxLength={120} value={one.particular} invalid={!!oneErrors.particular} onChangeText={(v) => setOne({ ...one, particular: v })} />
            </Field>
          </View>
          <SplitPanel
            categories={normal}
            value={split}
            onChange={setSplit}
            total={splitTotal}
            currencySymbol={currency.symbol}
            money={money}
            term={{ one: t.category, many: t.categories }}
            onCreate={() => openCategory({ type: "NORMAL", onCreated: (c) => setSplit((sp) => (sp && !sp.ids.includes(c.id) ? { ...sp, ids: [...sp.ids, c.id] } : sp)) })}
          />
          {showSource && (
            <Field label="Paid from">
              <SourceSelect value={source} onChange={setSource} />
            </Field>
          )}
        </>
      ) : (
        <>
          <Field label={t.Category} required>
            <View className="flex-row gap-2">
              <CategorySelect categories={normal} value={categoryId || null} onChange={setCategoryId} invalid={!categoryId && !!formError} className="min-w-0 flex-1 rounded-xl" />
              {/* Opens over this sheet: what's typed here stays, and the new one is selected once created. */}
              <Button
                variant="outline"
                icon={Plus}
                className="rounded-xl px-3"
                textClassName="text-primary"
                accessibilityLabel={`New ${t.category}`}
                onPress={() =>
                  openCategory({
                    type: "NORMAL",
                    onCreated: (c) => {
                      setCategoryId(c.id);
                      setFormError(null);
                    },
                  })
                }
              >
                {`New ${t.Category}`}
              </Button>
            </View>
          </Field>
          {showSource && (
            <Field label="Paid from">
              <SourceSelect value={source} onChange={setSource} />
            </Field>
          )}

          {/* One card per expense: amount and date, then its name. */}
          <View className="gap-3">
            {rows.map((r, idx) => {
              const e = errors[r.key] ?? {};
              return (
                <View key={r.key} className="gap-2 rounded-2xl border border-border bg-card px-3 pb-3 pt-1.5">
                  <View className="flex-row items-center justify-between">
                    <Text className="text-xs font-medium text-muted-foreground">{rows.length > 1 ? `Expense ${idx + 1}` : "Expense"}</Text>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Remove expense ${idx + 1}`} hitSlop={8} onPress={() => removeRow(r.key)} className="h-8 w-8 items-center justify-center rounded-lg active:bg-accent">
                      <Icon as={Trash2} size={17} className="text-muted-foreground" />
                    </Pressable>
                  </View>
                  <View className="flex-row gap-2">
                    <View className="min-w-0 flex-1">
                      <MoneyInput
                        ref={(el) => {
                          refs.current.set(`${r.key}-amount`, el);
                        }}
                        accessibilityLabel={`Amount ${idx + 1}`}
                        currencySymbol={currency.symbol}
                        placeholder="Amount"
                        value={r.amount}
                        invalid={!!e.amount}
                        className="rounded-xl font-semibold text-destructive"
                        returnKeyType="next"
                        submitBehavior="submit"
                        onSubmitEditing={() => refs.current.get(`${r.key}-particular`)?.focus()}
                        onChangeText={(v) => update(r.key, { amount: cleanAmount(v) })}
                      />
                      {e.amount ? <Text className="mt-1 text-xs text-destructive">{e.amount}</Text> : null}
                    </View>
                    <View className="min-w-0 flex-1">
                      <ExpenseDateInput chevron className="rounded-xl" value={r.expenseDate} invalid={!!e.expenseDate} onChange={(v) => update(r.key, { expenseDate: v })} />
                      {e.expenseDate ? <Text className="mt-1 text-xs text-destructive">{e.expenseDate}</Text> : null}
                    </View>
                  </View>
                  <View>
                    <IconInput
                      ref={(el) => {
                        refs.current.set(`${r.key}-particular`, el);
                      }}
                      icon={Tag}
                      accessibilityLabel={`Expense name ${idx + 1}`}
                      placeholder="Expense name"
                      value={r.particular}
                      maxLength={120}
                      invalid={!!e.particular}
                      className="rounded-xl"
                      returnKeyType="next"
                      submitBehavior="submit"
                      onSubmitEditing={() => nextFrom(idx)}
                      onChangeText={(v) => update(r.key, { particular: v })}
                    />
                    {e.particular ? <Text className="mt-1 text-xs text-destructive">{e.particular}</Text> : null}
                  </View>
                </View>
              );
            })}
            <View className="flex-row flex-wrap items-center justify-between gap-2">
              <Button variant="outline" size="sm" icon={Plus} className="rounded-xl" textClassName="text-primary" onPress={() => addRow()}>
                Add item
              </Button>
              <Text className="text-sm text-muted-foreground">
                {filled.length} {filled.length === 1 ? "entry" : "entries"} · <Text className="text-sm font-semibold text-destructive">{money(total)}</Text>
              </Text>
            </View>
          </View>
        </>
      )}
      <FormAlert message={formError} />
    </Dialog>
  );
}
