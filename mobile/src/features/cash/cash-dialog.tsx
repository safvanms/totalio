import * as React from "react";
import { TextInput, View } from "react-native";
import { addDays, endOfMonth, startOfMonth } from "date-fns";
import { Button, Dialog, Field, Input, Text, Textarea, toast } from "~/components/ui";
import { DateField } from "~/components/shared/date-field";
import { useSaveCash } from "~/hooks/use-data";
import { useFormat } from "~/hooks/use-settings";
import { useZodForm } from "~/hooks/use-form";
import { errorMessage } from "~/lib/api";
import { useDialogs } from "~/stores/dialog-store";
import { useTheme, alpha } from "~/lib/theme";
import { cn } from "~/lib/utils";
import { retentionCutoffKey, toDateKey, todayKey } from "@/lib/dates";
import { sourceLabel } from "@/lib/sources";
import { cashInputSchema } from "@/lib/validation";
import { Chip, FormAlert, cleanAmount, useOpenSession } from "./kit";
import { SourcePicker } from "./source-fields";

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

/** "Add money" / "Edit money added" (mounted once in GlobalDialogs, opened with useDialogs().openCash). */
export function CashDialog() {
  const open = useDialogs((s) => s.cash.open);
  const session = useOpenSession(open);
  return <CashDialogBody key={session} />;
}

function CashDialogBody() {
  const { cash: state, closeCash } = useDialogs();
  const editing = state.entry ?? null;
  const save = useSaveCash();
  const { currency, money } = useFormat();
  const { colors } = useTheme();
  const month = periods()[0];
  const form = useZodForm(
    cashInputSchema,
    editing
      ? {
          title: editing.title,
          amount: String(editing.amount) as unknown as number,
          startDate: editing.startDate,
          endDate: editing.endDate,
          note: editing.note ?? "",
          sourceType: editing.sourceType ?? "CASH",
          bankName: editing.bankName ?? "",
        }
      : { title: "", amount: "" as unknown as number, startDate: month.from, endDate: month.to, note: "", sourceType: state.source?.sourceType ?? "CASH", bankName: state.source?.bankName ?? "" },
  );
  const e = form.errors;
  const { title, startDate, endDate, amount, sourceType, bankName } = form.values;

  const onSubmit = form.handleSubmit(async (v) => {
    try {
      await save.mutateAsync({ ...v, id: editing?.id });
      toast.success(editing ? "Saved" : `${money(v.amount)} added to ${sourceLabel(v)}`);
      closeCash();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  });

  return (
    <Dialog
      open={state.open}
      onOpenChange={(o) => !o && closeCash()}
      title={editing ? "Edit money added" : "Add money"}
      footer={
        <>
          <Button variant="outline" onPress={closeCash}>
            Cancel
          </Button>
          <Button loading={form.submitting} onPress={onSubmit}>
            {editing ? "Save changes" : "Add money"}
          </Button>
        </>
      }
    >
      {/* The amount first: big, green and centred (money coming in). */}
      <View className="items-center rounded-2xl bg-success/10 px-4 py-4">
        <Text className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Amount <Text className="text-xs text-destructive">*</Text>
        </Text>
        <View className={cn("mt-1.5 h-16 w-full max-w-xs flex-row items-center justify-center gap-1 rounded-xl border border-success/30 bg-background px-4", e.amount && "border-destructive")}>
          <Text className="text-2xl font-semibold text-success">{currency.symbol}</Text>
          <TextInput
            accessibilityLabel="Amount"
            autoFocus={!editing}
            keyboardType="decimal-pad"
            inputMode="decimal"
            placeholder="0"
            placeholderTextColor={alpha(colors.success, 0.4)}
            value={String(amount ?? "")}
            onChangeText={(t) => form.set("amount", cleanAmount(t) as unknown as number)}
            className="min-w-[40px] text-center text-4xl font-bold text-success"
            style={{ color: colors.success, paddingVertical: 0 }}
          />
        </View>
        {e.amount ? <Text className="mt-1.5 text-xs text-destructive">{e.amount}</Text> : null}
      </View>
      <Field label="Particulars" error={e.title} required>
        <Input {...form.field("title")} placeholder="e.g. Salary" maxLength={60} autoComplete="off" autoCorrect={false} />
        <View className="flex-row flex-wrap gap-1.5" accessibilityLabel="Quick names">
          {TITLES.map((t) => (
            <Chip key={t} label={t} active={title === t} onPress={() => form.set("title", t)} />
          ))}
        </View>
      </Field>
      <View className="gap-2">
        <Text className="text-sm font-medium">Where is it?</Text>
        <SourcePicker
          value={{ sourceType: sourceType === "BANK" ? "BANK" : "CASH", bankName: (bankName as string | null | undefined) ?? null }}
          onChange={(v) => {
            form.set("sourceType", v.sourceType);
            form.set("bankName", v.bankName ?? "");
          }}
        />
        {e.bankName ? <Text className="text-xs text-destructive">{e.bankName}</Text> : null}
      </View>
      <View className="gap-2">
        <Text className="text-sm font-medium">Period</Text>
        <View className="flex-row flex-wrap gap-1.5">
          {periods().map((p) => (
            <Chip
              key={p.label}
              label={p.label}
              active={startDate === p.from && endDate === p.to}
              onPress={() => {
                form.set("startDate", p.from);
                form.set("endDate", p.to);
              }}
            />
          ))}
        </View>
      </View>
      <View className="flex-row gap-3">
        <Field label="From" error={e.startDate} required className="flex-1">
          <DateField value={startDate} onChange={(d) => d && form.set("startDate", d)} min={retentionCutoffKey()} max={todayKey()} invalid={!!e.startDate} />
        </Field>
        <Field label="Until" error={e.endDate} required className="flex-1">
          <DateField value={endDate} onChange={(d) => d && form.set("endDate", d)} min={startDate || retentionCutoffKey()} invalid={!!e.endDate} />
        </Field>
      </View>
      <Field label="Note" error={e.note}>
        <Textarea value={(form.values.note as string | null | undefined) ?? ""} onChangeText={(t) => form.set("note", t)} placeholder="Optional" maxLength={500} />
      </Field>
      <FormAlert message={e.root} />
    </Dialog>
  );
}
