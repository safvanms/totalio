"use client";

import { useState } from "react";
import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/overlays";
import { Field, Input } from "@/components/ui/primitives";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useChangeBank } from "@/hooks/use-data";
import { useFormat } from "@/hooks/use-settings";
import { errorMessage } from "@/lib/api-client";
import { sourceKey, sourceLabel } from "@/lib/sources";
import { bankChangeSchema } from "@/lib/validation";
import type { SourceBalance } from "@/lib/cash";

/**
 * The "⋯" menu on a bank's tile: rename it (fixes a typo, or merges it into
 * another bank) or delete it (e.g. added by mistake). Both change every entry
 * that uses the bank, since a bank only exists through its entries.
 */
export function BankActions({ bank, others }: { bank: SourceBalance; others: SourceBalance[] }) {
  const { money } = useFormat();
  const change = useChangeBank();
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const label = sourceLabel(bank);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${label}`} className="-my-1 -mr-2 ml-auto shrink-0">
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setRenaming(true)}>
            <Pencil /> Rename
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setDeleting(true)} className="text-destructive focus:text-destructive">
            <Trash2 /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <RenameBankDialog open={renaming} onOpenChange={setRenaming} bank={bank} others={others} />

      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={`Delete ${label}?`}
        description={
          <>
            All money added to {label} ({money(bank.added)} this period, plus any earlier periods) and its transfers will be removed. Expenses paid from{" "}
            {label} are kept and will count as Cash in hand. This can&apos;t be undone.
          </>
        }
        loading={change.isPending}
        onConfirm={async () => {
          await change.mutateAsync({ action: "delete", bankName: bank.bankName });
          toast.success(`${label} deleted`);
          setDeleting(false);
        }}
      />
    </>
  );
}

function RenameBankDialog({
  open,
  onOpenChange,
  bank,
  others,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  bank: SourceBalance;
  others: SourceBalance[];
}) {
  const change = useChangeBank();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const label = sourceLabel(bank);

  // Start from the current name each time it opens.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setName(bank.bankName ?? "");
      setError(null);
    }
  }

  const newKey = sourceKey({ sourceType: "BANK", bankName: name });
  const mergeInto = others.find((o) => o.key === newKey && o.key !== bank.key);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = bankChangeSchema.safeParse({ action: "rename", bankName: bank.bankName, newName: name });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Enter a name for the bank");
      return;
    }
    try {
      await change.mutateAsync(parsed.data);
      toast.success(mergeInto ? `${label} merged into ${mergeInto.label}` : `Renamed to ${name.trim()}`);
      onOpenChange(false);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
          <DialogHeader>
            <DialogTitle>Rename {label}</DialogTitle>
            <DialogDescription className="sr-only">Every money entry, transfer and expense that uses {label} will use the new name.</DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-3 pb-5">
            <Field label="Bank name" htmlFor="bank-rename" error={error ?? undefined} required>
              <Input
                id="bank-rename"
                autoFocus
                maxLength={40}
                placeholder="e.g. SBI"
                value={name}
                aria-invalid={!!error}
                onChange={(e) => {
                  setName(e.target.value);
                  setError(null);
                }}
              />
            </Field>
            {mergeInto && (
              <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground" role="status">
                You already have <span className="font-medium text-foreground">{mergeInto.label}</span>. {label} will be merged into it, and
                transfers between the two will be removed.
              </p>
            )}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={change.isPending} onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={change.isPending}>
              {mergeInto ? "Merge" : "Rename"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
