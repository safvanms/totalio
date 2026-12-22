import * as React from "react";
import { TextInput, View } from "react-native";
import { Plus, Shapes } from "lucide-react-native";
import { Button, Dialog, Field, Input, Textarea } from "~/components/ui";
import { EmptyState } from "~/components/shared/common";
import { useCategories, useCreateExpenses, useUpdateExpense } from "~/hooks/use-data";
import { useFormat } from "~/hooks/use-settings";
import { useTerms } from "~/hooks/use-terms";
import { useZodForm } from "~/hooks/use-form";
import { errorMessage } from "~/lib/api";
import { useDialogs } from "~/stores/dialog-store";
import { formatDateKey, retentionCutoffKey, todayKey } from "@/lib/dates";
import { normalizeSource } from "@/lib/sources";
import { expenseInputSchema, type ExpenseInput } from "@/lib/validation";
import type { BillScanResult } from "@/lib/bill-scan-types";
import { BillScan, matchCategory, type BillFillOptions } from "./bill-scan";
import { CategorySelect, cleanAmount, ExpenseDateInput, FormAlert, MoneyInput, SourceSelect, useMoneySources, useShowSourceSelect } from "./parts";

type Values = Omit<ExpenseInput, "amount"> & { amount: string };

const blankValues = (): Values => ({ categoryId: "", particular: "", amount: "", expenseDate: todayKey(), description: "", notes: "", sourceType: "CASH", bankName: null });

/** Add or edit one expense (the website's ExpenseFormDialog), with "Add from a bill". */
export function ExpenseFormDialog() {
  const { expense: state, closeExpense, openCategory } = useDialogs();
  const editing = state.expense ?? null;
  const { data: categories = [] } = useCategories();
  const normal = React.useMemo(() => categories.filter((c) => c.type === "NORMAL"), [categories]);
  const t = useTerms();
  const create = useCreateExpenses();
  const update = useUpdateExpense();
  const { currency } = useFormat();
  const sources = useMoneySources();
  const form = useZodForm(expenseInputSchema, blankValues() as unknown as ExpenseInput);
  const values = form.values as unknown as Values;
  const particularRef = React.useRef<React.ComponentRef<typeof TextInput>>(null);
  const [scanKey, setScanKey] = React.useState(0);

  React.useEffect(() => {
    if (!state.open) return;
    setScanKey((k) => k + 1);
    form.setValues(
      (editing
        ? {
            categoryId: editing.categoryId,
            particular: editing.particular,
            amount: String(editing.amount),
            expenseDate: editing.expenseDate,
            description: editing.description ?? "",
            notes: editing.notes ?? "",
            ...normalizeSource(editing.sourceType, editing.bankName),
          }
        : {
            ...blankValues(),
            categoryId: state.categoryId ?? (normal.length === 1 ? normal[0].id : ""),
            sourceType: sources.fallback.sourceType,
            bankName: sources.fallback.bankName,
          }) as unknown as ExpenseInput,
    );
    for (const k of ["root", "categoryId", "particular", "amount", "expenseDate", "description", "notes"] as const) form.setError(k, undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.open, editing?.id]);

  const set = <K extends keyof Values>(k: K, v: Values[K]) => form.set(k as keyof ExpenseInput & string, v as never);

  const submit = (another: boolean) =>
    form.handleSubmit(async (v) => {
      try {
        if (editing) {
          await update.mutateAsync({ id: editing.id, input: v });
          closeExpense();
        } else {
          await create.mutateAsync([v]);
          if (another) {
            form.setValues({ ...(values as unknown as ExpenseInput), particular: "", amount: "" as unknown as number, description: "", notes: "" });
            setTimeout(() => particularRef.current?.focus(), 50);
          } else closeExpense();
        }
      } catch (e) {
        form.setError("root", errorMessage(e));
      }
    })();

  /** A bill was read: fill the form, and list anything the user should check. */
  const fillFromBill = (r: BillScanResult, { replace }: BillFillOptions): string[] => {
    const notes: string[] = [];
    const cat = matchCategory(r, normal);
    if (cat) set("categoryId", cat.id);
    else if (!values.categoryId) notes.push(`Choose a ${t.category}: we couldn't tell which one fits${r.categoryHint ? ` (looks like ${r.categoryHint})` : ""}.`);
    const name = (r.title || r.merchant || "").slice(0, 120);
    // Another bill replaces the last one: nothing of the old bill stays where the new one has no value.
    if (name || replace) set("particular", name);
    if (r.total != null) set("amount", String(r.total));
    else if (replace) set("amount", "");
    else notes.push("We couldn't read the total. Please enter the amount.");
    if (r.currency && r.currency !== currency.code) notes.push(`The bill is in ${r.currency}, your amounts are in ${currency.code}. Convert the amount if needed.`);
    if (r.date && r.date >= retentionCutoffKey() && r.date <= todayKey()) set("expenseDate", r.date);
    else if (r.date) notes.push(`The bill is dated ${formatDateKey(r.date, "dd MMM yyyy")}, outside the dates you can add, so today's date is used.`);
    else notes.push("No date found on the bill, so today's date is used.");
    const desc = [r.merchant && r.merchant !== name ? r.merchant : null, r.billNumber ? `Bill no. ${r.billNumber}` : null].filter(Boolean).join(" · ");
    set("description", desc.slice(0, 500));
    const items = r.items.map((i) => (i.amount != null ? `${i.name}: ${i.amount}` : i.name)).join("\n");
    set("notes", items.slice(0, 1000));
    if (r.problem) notes.push(r.problem);
    if (r.confidence === "low" && !r.problem) notes.push("Parts of the bill were hard to read. Please check the amount and date.");
    return notes;
  };

  const err = form.errors;
  const source = normalizeSource(values.sourceType, values.bankName);
  const showSource = useShowSourceSelect(editing);
  const busy = form.submitting;

  if (normal.length === 0 && !editing) {
    return (
      <Dialog open={state.open} onOpenChange={(o) => !o && closeExpense()} title="Add expenses">
        <EmptyState
          icon={Shapes}
          title={`Create a ${t.category} first`}
          description={t.business ? "Entries are recorded in ledgers such as Rent, Electricity or Staff salaries." : "Expenses live inside normal categories such as Train Tickets or Food."}
          action={
            <Button
              onPress={() => {
                closeExpense();
                openCategory({ type: "NORMAL" });
              }}
            >
              {`Create ${t.category}`}
            </Button>
          }
        />
      </Dialog>
    );
  }

  return (
    <Dialog
      open={state.open}
      onOpenChange={(o) => !o && closeExpense()}
      size="lg"
      title={editing ? "Edit expense" : "Add expense"}
      bodyClassName="pb-5"
      footer={
        <>
          <Button variant="outline" onPress={closeExpense}>
            Cancel
          </Button>
          {!editing && (
            <Button variant="secondary" onPress={() => submit(true)} disabled={busy}>
              Save & new
            </Button>
          )}
          <Button loading={busy} onPress={() => submit(false)}>
            {editing ? "Save changes" : "Add expense"}
          </Button>
        </>
      }
    >
      {!editing && <BillScan key={scanKey} onResult={fillFromBill} />}
      <Field label={t.Category} error={err.categoryId} required>
        <View className="flex-row gap-2">
          <CategorySelect categories={normal} value={values.categoryId || null} onChange={(id) => set("categoryId", id)} invalid={!!err.categoryId} className="min-w-0 flex-1" />
          {/* Opens over this sheet: what's typed here stays, and the new one is selected once created. */}
          <Button variant="outline" icon={Plus} className="rounded-xl px-3" textClassName="text-primary" accessibilityLabel={`New ${t.category}`} onPress={() => openCategory({ type: "NORMAL", onCreated: (c) => set("categoryId", c.id) })}>
            {`New ${t.Category}`}
          </Button>
        </View>
      </Field>
      <Field label="Particular" error={err.particular} required>
        <Input ref={particularRef} placeholder="Add expense name" maxLength={120} value={values.particular} invalid={!!err.particular} onChangeText={(v) => set("particular", v)} returnKeyType="next" />
      </Field>
      <View className="flex-row gap-3">
        <Field label="Amount" error={err.amount} required className="flex-1">
          <MoneyInput currencySymbol={currency.symbol} className="font-semibold text-destructive" value={values.amount} invalid={!!err.amount} onChangeText={(v) => set("amount", cleanAmount(v))} />
        </Field>
        <Field label="Date" error={err.expenseDate} required className="flex-1">
          <ExpenseDateInput value={values.expenseDate} onChange={(v) => set("expenseDate", v)} invalid={!!err.expenseDate} />
        </Field>
      </View>
      {showSource && (
        <Field label="Paid from">
          <SourceSelect
            value={source}
            onChange={(v) => {
              set("sourceType", v.sourceType);
              set("bankName", v.bankName);
            }}
          />
        </Field>
      )}
      <Field label="Description" error={err.description}>
        <Input placeholder="Optional" maxLength={500} value={values.description ?? ""} onChangeText={(v) => set("description", v)} />
      </Field>
      <Field label="Notes" error={err.notes}>
        <Textarea placeholder="Optional" maxLength={1000} value={values.notes ?? ""} onChangeText={(v) => set("notes", v)} />
      </Field>
      <FormAlert message={err.root} />
    </Dialog>
  );
}
