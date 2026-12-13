import * as React from "react";
import { View } from "react-native";
import { Banknote, Landmark } from "lucide-react-native";
import { Icon, Input, Select, Text } from "~/components/ui";
import { cn } from "~/lib/utils";
import { BANK_SUGGESTIONS, toOption, type MoneySource, type SourceLike } from "@/lib/sources";
import { Chip, RadioTiles } from "./kit";
import { useMoneySources } from "./source-style";

export function SourceIcon({ source, className, size = 16 }: { source: SourceLike | null | undefined; className?: string; size?: number }) {
  return <Icon as={source?.sourceType === "BANK" ? Landmark : Banknote} size={size} className={className} />;
}

/** "Add money": cash in hand or a bank, with an optional bank name. Nothing chosen = cash in hand. */
export function SourcePicker({ value, onChange }: { value: MoneySource; onChange: (v: MoneySource) => void }) {
  return (
    <View className="gap-2.5">
      <RadioTiles
        label="Where is this money?"
        value={value.sourceType}
        onChange={(t) => onChange(t === "CASH" ? { sourceType: "CASH", bankName: null } : { sourceType: "BANK", bankName: value.bankName })}
        options={[
          { value: "CASH", label: "Cash in hand", icon: Banknote },
          { value: "BANK", label: "Bank", icon: Landmark },
        ]}
      />
      {value.sourceType === "BANK" && (
        <BankNameField
          label={
            <Text className="text-xs font-medium text-muted-foreground">
              Bank name <Text className="text-xs font-normal text-muted-foreground">(optional)</Text>
            </Text>
          }
          value={value.bankName ?? ""}
          onChange={(bankName) => onChange({ sourceType: "BANK", bankName })}
        />
      )}
    </View>
  );
}

/** Bank name with one-tap suggestions (the user's own banks first, then common ones). */
export function BankNameField({ label, value, onChange, className }: { label: React.ReactNode; value: string; onChange: (v: string) => void; className?: string }) {
  const { options } = useMoneySources();
  const known = options.filter((o) => o.sourceType === "BANK" && o.bankName).map((o) => o.bankName!);
  const suggestions = [...new Set([...known, ...BANK_SUGGESTIONS])].slice(0, 8);
  return (
    <View className={cn("gap-2", className)}>
      {label}
      <Input placeholder="e.g. SBI, HDFC" maxLength={40} autoComplete="off" autoCorrect={false} value={value} onChangeText={onChange} accessibilityLabel="Bank name" />
      <View className="flex-row flex-wrap gap-1.5" accessibilityLabel="Bank suggestions">
        {suggestions.map((b) => (
          <Chip key={b} label={b} active={value.trim().toLowerCase() === b.toLowerCase()} onPress={() => onChange(b)} />
        ))}
      </View>
    </View>
  );
}

/** Expenses: which account the money came out of ("Paid from"). */
export function SourceSelect({ value, onChange, className }: { value: MoneySource; onChange: (v: MoneySource) => void; className?: string }) {
  const { options } = useMoneySources();
  const current = toOption(value);
  const list = options.some((o) => o.key === current.key) ? options : [...options, current];
  return (
    <Select
      className={className}
      title="Paid from"
      value={current.key}
      onChange={(k) => {
        const o = list.find((x) => x.key === k);
        if (o) onChange({ sourceType: o.sourceType, bankName: o.bankName });
      }}
      options={list.map((o) => ({ value: o.key, label: o.label, left: <SourceIcon source={o} className="text-muted-foreground" /> }))}
    />
  );
}

/** True when a "Paid from" choice is worth showing. */
export function useShowSourceSelect(current?: SourceLike | null) {
  const { options } = useMoneySources();
  if (options.length > 1) return true;
  return !!current && options.length === 1 && toOption(current).key !== options[0].key;
}
