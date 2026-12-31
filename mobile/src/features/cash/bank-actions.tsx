import * as React from "react";
import { Pressable, View } from "react-native";
import { Banknote, Landmark, MoreHorizontal, Pencil, Trash2 } from "lucide-react-native";
import { Button, Dialog, Field, Icon, Input, Text, confirm, toast } from "~/components/ui";
import { useChangeBank } from "~/hooks/use-data";
import { useFormat } from "~/hooks/use-settings";
import { errorMessage } from "~/lib/api";
import { sourceKey, sourceLabel } from "@/lib/sources";
import { bankChangeSchema } from "@/lib/validation";
import type { SourceBalance } from "@/lib/cash";
import { ActionSheet, SheetGlyph } from "./kit";

/**
 * The "⋯" on a bank's tile (the website's BankActions): rename it (fixes a
 * typo, or merges it into another bank) or delete it (e.g. added by mistake).
 * Both change every entry that uses the bank.
 */
/** `light`: on a coloured card (white icon). */
export function BankActions({ bank, others, light }: { bank: SourceBalance; others: SourceBalance[]; light?: boolean }) {
  const { money } = useFormat();
  const change = useChangeBank();
  const [menu, setMenu] = React.useState(false);
  const [renaming, setRenaming] = React.useState(false);
  const label = sourceLabel(bank);

  const remove = async () => {
    const ok = await confirm({
      title: `Delete ${label}?`,
      message: `All money added to ${label} (${money(bank.added)} this period, plus any earlier periods) and its transfers will be removed. Expenses paid from ${label} are kept and will count as Cash in hand. This can't be undone.`,
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    try {
      await change.mutateAsync({ action: "delete", bankName: bank.bankName });
      toast.success(`${label} deleted`);
    } catch {
      // The hook already showed the error.
    }
  };

  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={`Actions for ${label}`} hitSlop={10} onPress={() => setMenu(true)} className="-mr-1 rounded-md p-1 active:bg-accent">
        <Icon as={MoreHorizontal} size={18} className={light ? "text-white" : "text-muted-foreground"} />
      </Pressable>
      <ActionSheet
        open={menu}
        onOpenChange={setMenu}
        title={label}
        subtitle={bank.bankName ? "Bank account" : undefined}
        leading={<SheetGlyph icon={bank.bankName ? Landmark : Banknote} />}
        actions={[
          { label: "Rename", icon: Pencil, onPress: () => setRenaming(true) },
          { label: "Delete", icon: Trash2, destructive: true, onPress: remove },
        ]}
      />
      <RenameBankDialog open={renaming} onOpenChange={setRenaming} bank={bank} others={others} />
    </>
  );
}

function RenameBankDialog({ open, onOpenChange, bank, others }: { open: boolean; onOpenChange: (o: boolean) => void; bank: SourceBalance; others: SourceBalance[] }) {
  const change = useChangeBank();
  const [name, setName] = React.useState(bank.bankName ?? "");
  const [error, setError] = React.useState<string | null>(null);
  const label = sourceLabel(bank);

  // Start from the current name each time it opens.
  const [wasOpen, setWasOpen] = React.useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setName(bank.bankName ?? "");
      setError(null);
    }
  }

  const newKey = sourceKey({ sourceType: "BANK", bankName: name });
  const mergeInto = others.find((o) => o.key === newKey && o.key !== bank.key);

  const onSubmit = async () => {
    const parsed = bankChangeSchema.safeParse({ action: "rename", bankName: bank.bankName, newName: name });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Enter a name for the bank");
      return;
    }
    try {
      await change.mutateAsync(parsed.data);
      toast.success(mergeInto ? `${label} merged into ${mergeInto.label}` : `Renamed to ${name.trim()}`);
      onOpenChange(false);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title={`Rename ${label}`}
      footer={
        <>
          <Button variant="outline" disabled={change.isPending} onPress={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button loading={change.isPending} onPress={onSubmit}>
            {mergeInto ? "Merge" : "Rename"}
          </Button>
        </>
      }
    >
      <View className="gap-3">
        <Field label="Bank name" error={error ?? undefined} required>
          <Input
            autoFocus
            maxLength={40}
            placeholder="e.g. SBI"
            value={name}
            onChangeText={(t) => {
              setName(t);
              setError(null);
            }}
            returnKeyType="done"
            onSubmitEditing={onSubmit}
          />
        </Field>
        {mergeInto ? (
          <Text className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
            You already have {mergeInto.label}. {label} will be merged into it, and transfers between the two will be removed.
          </Text>
        ) : null}
      </View>
    </Dialog>
  );
}
