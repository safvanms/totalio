"use client";

import { SectionHeader } from "@/components/shared/common";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { ArrowDownLeft, ArrowUpRight, CheckCircle2, HandCoins, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { DateField } from "@/components/shared/date-field";
import { Button } from "@/components/ui/button";
import { Badge, Card, Field, Input, Skeleton, Textarea } from "@/components/ui/primitives";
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
import { Segmented } from "@/components/ui/select";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { CountUp } from "@/components/shared/count-up";
import { MoneyInput } from "@/components/expenses/expense-form-dialog";
import { useDeleteLoan, useLoans, useSaveLoan } from "@/hooks/use-data";
import { useFormat } from "@/hooks/use-settings";
import { errorMessage } from "@/lib/api-client";
import { todayKey } from "@/lib/dates";
import { sumMoney } from "@/lib/money";
import { loanInputSchema, type LoanInput, type LoanValues } from "@/lib/validation";
import type { LoanEntry, LoanType } from "@/lib/types";
import { cn, pluralize } from "@/lib/utils";

/* Totals ---------------------------------------------------------------- */

export interface LoanTotals {
  /** Still to pay back to others */
  owe: number;
  /** Still to get back from others */
  owed: number;
  oweCount: number;
  owedCount: number;
  any: boolean;
}

export function loanTotals(loans: LoanEntry[]): LoanTotals {
  const open = loans.filter((l) => !l.settled);
  const borrowed = open.filter((l) => l.type === "BORROWED");
  const lent = open.filter((l) => l.type === "LENT");
  return {
    owe: sumMoney(borrowed.map((l) => l.outstanding)),
    owed: sumMoney(lent.map((l) => l.outstanding)),
    oweCount: borrowed.length,
    owedCount: lent.length,
    any: loans.length > 0,
  };
}

const TYPE_TEXT: Record<LoanType, { title: string; person: string; tone: string; icon: typeof ArrowDownLeft }> = {
  BORROWED: { title: "Borrowed", person: "Borrowed from", tone: "bg-rose-500/10 text-rose-600 dark:text-rose-400", icon: ArrowDownLeft },
  LENT: { title: "Lent", person: "Lent to", tone: "bg-sky-500/10 text-sky-600 dark:text-sky-400", icon: ArrowUpRight },
};

/* Dashboard cards --------------------------------------------------------- */

/** Two cards with the combined amounts still open (shown once anything was added). */
export function LoanSummaryCards({ className }: { className?: string }) {
  const { data, isLoading } = useLoans();
  const { money } = useFormat();
  const t = useMemo(() => loanTotals(data ?? []), [data]);
  if (isLoading || !t.any) return null;
  const cards = [
    { type: "BORROWED" as const, label: "You owe (borrowed)", amount: t.owe, count: t.oweCount },
    { type: "LENT" as const, label: "Owed to you (lent)", amount: t.owed, count: t.owedCount },
  ];
  return (
    <section aria-label="Borrowing and lending" className={cn("grid grid-cols-2 gap-3 sm:gap-5", className)}>
      {cards.map((c) => {
        const Icon = TYPE_TEXT[c.type].icon;
        return (
          <Link key={c.type} href="/cash#loans" className="group rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Card className="flex h-full min-w-0 flex-col p-3 transition-shadow group-hover:shadow-elevated-hover xs:p-4 sm:p-5">
              <div className="flex items-start justify-between gap-2 sm:gap-3">
                <p className="min-w-0 text-xs font-medium leading-snug text-muted-foreground sm:text-[13px]">{c.label}</p>
                <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-lg xs:h-8 xs:w-8 sm:h-9 sm:w-9 sm:rounded-xl", TYPE_TEXT[c.type].tone)}>
                  <Icon className="h-3.5 w-3.5 xs:h-4 xs:w-4 sm:h-[18px] sm:w-[18px]" />
                </span>
              </div>
              <div className="mt-auto min-w-0 pt-1">
                <div className="truncate text-lg font-semibold tracking-tight xs:text-xl sm:text-2xl">
                  <CountUp value={c.amount} format={(n) => money(n)} />
                </div>
                <p className="mt-0.5 truncate text-[11px] text-muted-foreground sm:mt-1 sm:text-xs">
                  {c.count ? `${pluralize(c.count, "open entry", "open entries")}` : "All settled"}
                </p>
              </div>
            </Card>
          </Link>
        );
      })}
    </section>
  );
}

/* Account page section ------------------------------------------------------ */

export function LoansSection() {
  const { data, isLoading, error } = useLoans();
  const { money, date } = useFormat();
  const del = useDeleteLoan();
  const save = useSaveLoan();
  const [tab, setTab] = useState<LoanType>("BORROWED");
  const [editing, setEditing] = useState<{ open: boolean; loan: LoanEntry | null; type: LoanType }>({ open: false, loan: null, type: "BORROWED" });
  const [deleting, setDeleting] = useState<LoanEntry | null>(null);

  const loans = useMemo(() => data ?? [], [data]);
  const t = loanTotals(loans);
  const list = loans.filter((l) => l.type === tab);
  const today = todayKey();

  const settle = async (l: LoanEntry) => {
    try {
      await save.mutateAsync({
        id: l.id,
        type: l.type,
        person: l.person,
        amount: l.amount,
        repaid: l.amount,
        loanDate: l.loanDate,
        dueDate: l.dueDate,
        note: l.note,
      });
      toast.success(l.type === "BORROWED" ? `Marked as paid back to ${l.person}` : `Marked as received from ${l.person}`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <Card id="loans" className="mt-5 scroll-mt-24 overflow-hidden">
      <SectionHeader
        icon={HandCoins}
        title="Borrowing & lending"
        description="Money you owe others and money others owe you. It doesn't change your balance."
        action={{ label: "Add entry", onClick: () => setEditing({ open: true, loan: null, type: tab }) }}
      />

      <div className="grid grid-cols-2 gap-3 px-4 pt-4 sm:px-6">
        <div className="rounded-xl bg-rose-500/[0.08] px-3 py-2.5">
          <p className="text-xs text-muted-foreground">You owe</p>
          <p className="truncate text-lg font-semibold tabular text-rose-600 dark:text-rose-400">{money(t.owe)}</p>
        </div>
        <div className="rounded-xl bg-sky-500/[0.08] px-3 py-2.5">
          <p className="text-xs text-muted-foreground">Owed to you</p>
          <p className="truncate text-lg font-semibold tabular text-sky-600 dark:text-sky-400">{money(t.owed)}</p>
        </div>
      </div>

      <div className="px-4 pt-4 sm:px-6">
        <Segmented
          ariaLabel="Borrowed or lent"
          size="xs"
          fill
          className="sm:inline-flex sm:w-auto"
          value={tab}
          onChange={setTab}
          options={[
            { value: "BORROWED", label: `Borrowed (${loans.filter((l) => l.type === "BORROWED").length})` },
            { value: "LENT", label: `Lent (${loans.filter((l) => l.type === "LENT").length})` },
          ]}
        />
      </div>

      {error ? (
        <p className="px-6 py-6 text-sm text-destructive">{errorMessage(error)}</p>
      ) : isLoading ? (
        <div className="space-y-2 p-4">
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </div>
      ) : list.length === 0 ? (
        <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
          <HandCoins className="h-9 w-9 text-muted-foreground/60" />
          <p className="font-medium">{tab === "BORROWED" ? "Nothing borrowed yet" : "Nothing lent yet"}</p>
          <p className="max-w-sm text-sm text-muted-foreground">{tab === "BORROWED" ? "Add money you took from someone, and when you plan to pay it back." : "Add money you gave someone, and when they should pay it back."}</p>
        </div>
      ) : (
        <ul className="space-y-2.5 p-4 sm:px-6">
          {list.map((l) => {
            const T = TYPE_TEXT[l.type];
            const overdue = !l.settled && !!l.dueDate && l.dueDate < today;
            return (
              <li key={l.id} className={cn("flex items-center gap-3 rounded-2xl border bg-card p-3 shadow-sm sm:p-4", l.settled && "opacity-75")}>
                <span className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-xl", T.tone)}>
                  <T.icon className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="truncate font-semibold">{l.person}</span>
                    {l.settled ? <Badge variant="success">Settled</Badge> : overdue ? <Badge variant="destructive">Overdue</Badge> : null}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {date(l.loanDate)}
                    {l.dueDate ? ` · due ${date(l.dueDate)}` : ""}
                    {l.repaid > 0 && !l.settled ? ` · ${money(l.repaid)} of ${money(l.amount)} paid back` : ""}
                    {l.note ? ` · ${l.note}` : ""}
                  </p>
                </div>
                <span className="shrink-0 text-right">
                  <span className="block text-sm font-semibold tabular">{money(l.settled ? l.amount : l.outstanding)}</span>
                  {!l.settled && l.repaid > 0 && <span className="block text-[11px] text-muted-foreground">left</span>}
                </span>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${l.person}`} className="-mr-2">
                      <MoreHorizontal />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {!l.settled && (
                      <DropdownMenuItem onSelect={() => settle(l)}>
                        <CheckCircle2 /> {l.type === "BORROWED" ? "Mark as paid back" : "Mark as received"}
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem onSelect={() => setEditing({ open: true, loan: l, type: l.type })}>
                      <Pencil /> Edit
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setDeleting(l)} className="text-destructive focus:text-destructive">
                      <Trash2 /> Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            );
          })}
        </ul>
      )}

      <LoanDialog
        open={editing.open}
        loan={editing.loan}
        type={editing.type}
        onClose={() => setEditing((e) => ({ ...e, open: false }))}
        onSaved={(type) => setTab(type)}
      />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete this entry with ${deleting?.person ?? ""}?`}
        description={deleting ? `${money(deleting.amount)} ${deleting.type === "BORROWED" ? "borrowed from" : "lent to"} ${deleting.person} will be removed.` : ""}
        loading={del.isPending}
        onConfirm={async () => {
          if (!deleting) return;
          await del.mutateAsync(deleting.id);
          toast.success("Deleted");
          setDeleting(null);
        }}
      />
    </Card>
  );
}

/* Add / edit dialog ------------------------------------------------------- */

function LoanDialog({
  open,
  loan,
  type,
  onClose,
  onSaved,
}: {
  open: boolean;
  loan: LoanEntry | null;
  type: LoanType;
  onClose: () => void;
  onSaved: (type: LoanType) => void;
}) {
  const save = useSaveLoan();
  const { currency, money } = useFormat();
  const form = useForm<LoanInput, unknown, LoanValues>({
    resolver: zodResolver(loanInputSchema),
    defaultValues: { type, person: "", amount: "" as unknown as number, repaid: 0, loanDate: todayKey(), dueDate: "", note: "" },
  });
  const err = form.formState.errors;

  useEffect(() => {
    if (!open) return;
    form.reset(
      loan
        ? {
            type: loan.type,
            person: loan.person,
            amount: loan.amount,
            repaid: loan.repaid,
            loanDate: loan.loanDate,
            dueDate: loan.dueDate ?? "",
            note: loan.note ?? "",
          }
        : { type, person: "", amount: "" as unknown as number, repaid: 0, loanDate: todayKey(), dueDate: "", note: "" },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, loan?.id]);

  const kind = form.watch("type") as LoanType;

  const onSubmit = form.handleSubmit(async (v) => {
    try {
      await save.mutateAsync({ ...v, id: loan?.id });
      toast.success(loan ? "Saved" : `${money(v.amount)} ${v.type === "BORROWED" ? "borrowed from" : "lent to"} ${v.person} added`);
      onSaved(v.type);
      onClose();
    } catch (e) {
      form.setError("root", { message: errorMessage(e) });
    }
  });

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="md">
        <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
          <DialogHeader>
            <DialogTitle>{loan ? "Edit entry" : "Add borrowing or lending"}</DialogTitle>
            <DialogDescription className="sr-only">Keep track of who owes whom. This doesn&apos;t change your balance.</DialogDescription>
          </DialogHeader>
          <DialogBody className="grid grid-cols-1 gap-4 pb-5 sm:grid-cols-2 [&>*]:min-w-0">
            <div className="grid grid-cols-2 gap-2 sm:col-span-2" role="radiogroup" aria-label="Type">
              {(["BORROWED", "LENT"] as const).map((t) => {
                const T = TYPE_TEXT[t];
                return (
                  <button
                    key={t}
                    type="button"
                    role="radio"
                    aria-checked={kind === t}
                    onClick={() => form.setValue("type", t, { shouldDirty: true })}
                    className={cn(
                      "flex h-11 items-center justify-center gap-2 rounded-lg border text-sm font-medium transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      kind === t && "border-primary bg-primary/10 text-primary hover:bg-primary/10",
                    )}
                  >
                    <T.icon className="h-4 w-4" /> {t === "BORROWED" ? "I borrowed" : "I lent"}
                  </button>
                );
              })}
            </div>
            <Field label={TYPE_TEXT[kind].person} htmlFor="loan-person" error={err.person?.message} required className="sm:col-span-2">
              <Input id="loan-person" placeholder="Name" maxLength={60} autoComplete="off" aria-invalid={!!err.person} {...form.register("person")} />
            </Field>
            <Field label="Amount" htmlFor="loan-amount" error={err.amount?.message} required>
              <MoneyInput id="loan-amount" currencySymbol={currency.symbol} placeholder="0.00" aria-invalid={!!err.amount} {...form.register("amount")} />
            </Field>
            <Field label="Paid back so far" htmlFor="loan-repaid" error={err.repaid?.message}>
              <MoneyInput id="loan-repaid" currencySymbol={currency.symbol} placeholder="0.00" aria-invalid={!!err.repaid} {...form.register("repaid")} />
            </Field>
            <Field label="Date" htmlFor="loan-date" error={err.loanDate?.message} required>
              <Controller control={form.control} name="loanDate" render={({ field }) => <DateField id="loan-date" max={todayKey()} invalid={!!err.loanDate} value={String(field.value ?? "")} onChange={field.onChange} />} />
            </Field>
            <Field label="Due date" htmlFor="loan-due" error={err.dueDate?.message}>
              <Controller control={form.control} name="dueDate" render={({ field }) => <DateField id="loan-due" clearable placeholder="Optional" invalid={!!err.dueDate} value={String(field.value ?? "")} onChange={field.onChange} />} />
            </Field>
            <Field label="Note" htmlFor="loan-note" error={err.note?.message} className="sm:col-span-2">
              <Textarea id="loan-note" rows={2} placeholder="Optional" maxLength={500} {...form.register("note")} />
            </Field>
            {err.root && (
              <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive sm:col-span-2">
                {err.root.message}
              </p>
            )}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={form.formState.isSubmitting}>
              {loan ? "Save changes" : "Add"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
