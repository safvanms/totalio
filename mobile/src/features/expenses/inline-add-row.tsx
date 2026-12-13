import * as React from "react";
import { TextInput, View } from "react-native";
import { Plus } from "lucide-react-native";
import { Button, Input, Text } from "~/components/ui";
import { useCreateExpenses } from "~/hooks/use-data";
import { useFormat } from "~/hooks/use-settings";
import { errorMessage } from "~/lib/api";
import { todayKey } from "@/lib/dates";
import { expenseInputSchema } from "@/lib/validation";
import type { MoneySource } from "@/lib/sources";
import { cleanAmount, ExpenseDateInput, MoneyInput, SourceSelect, useMoneySources, useShowSourceSelect } from "./parts";

/**
 * Always-visible entry row under a category's expense list (the website's InlineAddRow):
 * type, add, type the next one. The date is kept so a batch for one day is fast to enter.
 */
export function InlineAddRow({ categoryId }: { categoryId: string }) {
  const [particular, setParticular] = React.useState("");
  const [amount, setAmount] = React.useState("");
  const [date, setDate] = React.useState(todayKey());
  const [error, setError] = React.useState<string | null>(null);
  const create = useCreateExpenses();
  const { currency } = useFormat();
  const nameRef = React.useRef<React.ComponentRef<typeof TextInput>>(null);
  const amountRef = React.useRef<React.ComponentRef<typeof TextInput>>(null);
  const sources = useMoneySources();
  const showSource = useShowSourceSelect();
  const [picked, setPicked] = React.useState<MoneySource | null>(null);
  const source: MoneySource = picked ?? sources.fallback;

  const submit = async () => {
    const parsed = expenseInputSchema.safeParse({ categoryId, particular, amount, expenseDate: date, sourceType: source.sourceType, bankName: source.bankName });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the values");
      return;
    }
    setError(null);
    try {
      await create.mutateAsync([parsed.data]);
      setParticular("");
      setAmount("");
      nameRef.current?.focus();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <View accessibilityLabel="Quick add expense" className="gap-2 border-t border-border bg-muted/30 px-4 py-3">
      <Input
        ref={nameRef}
        placeholder="Add expense name"
        value={particular}
        maxLength={120}
        accessibilityLabel="Particular"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => amountRef.current?.focus()}
        onChangeText={setParticular}
      />
      <View className="flex-row gap-2">
        <View className="min-w-0 flex-1">
          <MoneyInput
            ref={amountRef}
            currencySymbol={currency.symbol}
            placeholder="Amount"
            accessibilityLabel="Amount"
            value={amount}
            returnKeyType="done"
            onSubmitEditing={submit}
            onChangeText={(v) => setAmount(cleanAmount(v))}
          />
        </View>
        <View className="min-w-0 flex-1">
          <ExpenseDateInput value={date} onChange={setDate} />
        </View>
      </View>
      {showSource && <SourceSelect value={source} onChange={setPicked} />}
      <Button loading={create.isPending} icon={create.isPending ? undefined : Plus} onPress={submit}>
        Add
      </Button>
      {error ? (
        <Text accessibilityRole="alert" className="text-xs text-destructive">
          {error}
        </Text>
      ) : null}
    </View>
  );
}
