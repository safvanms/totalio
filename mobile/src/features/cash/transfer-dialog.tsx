import * as React from "react";
import { View } from "react-native";
import { AlertTriangle, ArrowDown } from "lucide-react-native";
import { Button, Dialog, Field, Icon, Select, Text, Textarea, toast } from "~/components/ui";
import { DateField } from "~/components/shared/date-field";
import { useTransferCash } from "~/hooks/use-data";
import { useFormat } from "~/hooks/use-settings";
import { useZodForm } from "~/hooks/use-form";
import { errorMessage } from "~/lib/api";
import { alpha, useTheme } from "~/lib/theme";
import { cn } from "~/lib/utils";
import { balancesBySource, type CashPosition } from "@/lib/cash";
import { todayKey } from "@/lib/dates";
import { toMinor } from "@/lib/money";
import { sourceKey, sourceLabel } from "@/lib/sources";
import type { ExpensePoint } from "@/lib/types";
import { cashTransferSchema } from "@/lib/validation";
import { BigAmountInput, FormAlert, cleanAmount, useOpenSession } from "./kit";
import { SourceIcon, SourcePicker } from "./source-fields";

/**
 * Move money between accounts (a contra entry), as on the website's Account page: e.g. withdraw
 * ₹2,000 from SBI into cash in hand, or deposit cash into a bank. The combined balance stays the
 * same; one account goes down and the other up. Only within the current period.
 */
export function TransferDialog({ open, onOpenChange, position, points }: { open: boolean; onOpenChange: (o: boolean) => void; position: CashPosition; points: ExpensePoint[] }) {
  const session = useOpenSession(open);
  return <TransferBody key={session} open={open} onOpenChange={onOpenChange} position={position} points={points} />;
}

function TransferBody({ open, onOpenChange, position, points }: { open: boolean; onOpenChange: (o: boolean) => void; position: CashPosition; points: ExpensePoint[] }) {
  const { currency, money } = useFormat();
  const { colors } = useTheme();
  const transfer = useTransferCash();
  const accounts = React.useMemo(() => balancesBySource(position, points), [position, points]);
  const from = position.state === "active" ? position.from : todayKey();

  // From: the account with the most money. To: cash in hand, or the first other account.
  const form = useZodForm(
    cashTransferSchema,
    React.useMemo(() => {
      const richest = [...accounts].sort((a, b) => b.balance - a.balance)[0];
      const src = richest ?? { sourceType: "CASH" as const, bankName: null, key: "cash" };
      const other = src.key === "cash" ? accounts.find((a) => a.key !== "cash") : null;
      return {
        fromType: src.sourceType,
        fromBank: src.bankName,
        toType: src.key === "cash" ? ("BANK" as const) : ("CASH" as const),
        toBank: src.key === "cash" ? (other?.bankName ?? "") : null,
        amount: "" as unknown as number,
        date: todayKey(),
        note: "",
      };
      // Only the accounts as they were when the dialog opened.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );
  const e = form.errors;
  const { fromType, fromBank, toType, toBank, amount, date } = form.values;
  const fromSrc = { sourceType: fromType, bankName: fromBank ?? null };
  const toSrc = { sourceType: toType, bankName: toBank ?? null };
  const available = accounts.find((a) => a.key === sourceKey(fromSrc))?.balance ?? 0;
  const n = Number(amount);
  const tooMuch = n > 0 && toMinor(n) > toMinor(available);

  const onSubmit = form.handleSubmit(async (v) => {
    try {
      await transfer.mutateAsync(v);
      onOpenChange(false);
      toast.success(`${money(v.amount)} moved`, { description: `${sourceLabel({ sourceType: v.fromType, bankName: v.fromBank })} → ${sourceLabel({ sourceType: v.toType, bankName: v.toBank })}` });
    } catch (err) {
      toast.error(errorMessage(err));
    }
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && !form.submitting && onOpenChange(false)}
      title="Transfer between accounts"
      description="Move money from one account to another. Your total stays the same."
      footer={
        <>
          <Button variant="outline" disabled={form.submitting} onPress={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button loading={form.submitting} onPress={onSubmit}>
            Transfer
          </Button>
        </>
      }
    >
      <View className="items-center rounded-2xl bg-primary/10 px-4 py-4">
        <Text className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Amount <Text className="text-xs text-destructive">*</Text>
        </Text>
        <View className={cn("mt-1.5 h-16 w-full max-w-xs flex-row items-center justify-center rounded-xl border border-primary/30 bg-background px-4", e.amount && "border-destructive")}>
          <BigAmountInput
            symbol={currency.symbol}
            color={colors.primary}
            accessibilityLabel="Amount"
            autoFocus
            placeholderTextColor={alpha(colors.primary, 0.4)}
            value={String(amount ?? "")}
            onChangeText={(t) => form.set("amount", cleanAmount(t) as unknown as number)}
          />
        </View>
        {e.amount ? <Text className="mt-1.5 text-xs text-destructive">{e.amount}</Text> : null}
      </View>

      <Field label="From" required>
        <Select
          title="From"
          value={sourceKey(fromSrc)}
          onChange={(k) => {
            const a = accounts.find((x) => x.key === k);
            if (!a) return;
            form.set("fromType", a.sourceType);
            form.set("fromBank", a.bankName);
          }}
          options={accounts.map((a) => ({ value: a.key, label: a.label, description: money(a.balance), left: <SourceIcon source={a} className="text-muted-foreground" /> }))}
        />
      </Field>

      <View className="-my-1 items-center" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View className="h-8 w-8 items-center justify-center rounded-full border border-border bg-background">
          <Icon as={ArrowDown} size={16} className="text-muted-foreground" />
        </View>
      </View>

      <View className="gap-2">
        <Text className="text-sm font-medium">
          To <Text className="text-sm text-destructive">*</Text>
        </Text>
        <SourcePicker
          value={{ sourceType: toType === "BANK" ? "BANK" : "CASH", bankName: (toBank as string | null | undefined) ?? null }}
          onChange={(v) => {
            form.set("toType", v.sourceType);
            form.set("toBank", v.bankName ?? "");
          }}
        />
        {e.toBank ? <Text className="text-xs text-destructive">{e.toBank}</Text> : null}
      </View>

      {tooMuch ? (
        <View accessibilityRole="alert" className="flex-row gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2">
          <Icon as={AlertTriangle} size={16} className="text-warning" />
          <Text className="flex-1 text-xs">
            {sourceLabel(fromSrc)} has only <Text className="text-xs font-medium">{money(Math.max(0, available))}</Text> left. You can still move it, but {sourceLabel(fromSrc)} will go below
            zero.
          </Text>
        </View>
      ) : (
        <View className="rounded-lg bg-muted/60 px-3 py-2">
          <Text className="text-xs text-muted-foreground" accessibilityLiveRegion="polite">
            {sourceLabel(fromSrc)} has <Text className="text-xs font-medium">{money(available)}</Text>
            {n > 0 ? (
              <>
                {" → "}
                <Text className="text-xs font-medium">{money(available - n)}</Text> after; {sourceLabel(toSrc)} gets <Text className="text-xs font-medium">{money(n)}</Text>
              </>
            ) : null}
            .
          </Text>
        </View>
      )}

      <Field label="Date" error={e.date} required>
        <DateField value={date} onChange={(d) => d && form.set("date", d)} min={from} max={todayKey()} invalid={!!e.date} />
      </Field>
      <Field label="Note" error={e.note}>
        <Textarea value={(form.values.note as string | null | undefined) ?? ""} onChangeText={(t) => form.set("note", t)} placeholder="Optional, e.g. ATM withdrawal" maxLength={500} />
      </Field>
      <FormAlert message={e.root} />
    </Dialog>
  );
}
