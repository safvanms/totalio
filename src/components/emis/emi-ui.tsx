"use client";

import { useEffect, useMemo, useState, type BaseSyntheticEvent } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { AlarmClock, CalendarClock, CheckCircle2, MoreHorizontal, Pencil, Plus, ReceiptText, RotateCcw, Trash2, Undo2, X } from "lucide-react";
import { DateField } from "@/components/shared/date-field";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardDescription, CardHeader, CardTitle, Field, Input, Skeleton, Textarea } from "@/components/ui/primitives";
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
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/overlays";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { CategorySelect } from "@/components/shared/pickers";
import { MoneyInput } from "@/components/expenses/expense-form-dialog";
import { SourceSelect, useMoneySources } from "@/components/cash/source-fields";
import { useCategories, useDeleteEmi, useEmis, usePayEmi, useSaveEmi, useUnpayEmi } from "@/hooks/use-data";
import { useFormat } from "@/hooks/use-settings";
import { useTerms } from "@/hooks/use-terms";
import { errorMessage } from "@/lib/api-client";
import { todayKey } from "@/lib/dates";
import { addMonths, monthLabel, monthOf } from "@/lib/budget";
import { dueDateOf, dueReminders, emiSummary, endMonthFor, endMonthForRemaining, firstMonthFor, type Instalment } from "@/lib/emi";
import { emiInputSchema, type EmiInput, type EmiValues } from "@/lib/validation";
import type { Emi, EmiKind } from "@/lib/types";
import type { MoneySource } from "@/lib/sources";
import { cn, pluralize } from "@/lib/utils";
import { SECTION_RING_BASE, SECTION_RING_ON, useSectionFocus } from "@/hooks/use-section-focus";

/*
 * EMIs & monthly bills (every plan): the Budgets page section, the reminder
 * cards on the dashboard, and the add / edit and "Paid" dialogs.
 */

const KIND: Record<EmiKind, { label: string; one: string; icon: typeof CalendarClock }> = {
  EMI: { label: "EMI", one: "EMI", icon: CalendarClock },
  BILL: { label: "Monthly bill", one: "bill", icon: ReceiptText },
};

const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;

/** "Due in 3 days", "Due today", "Overdue by 2 days" */
export function dueText(i: Pick<Instalment, "daysLeft">) {
  if (i.daysLeft === 0) return "Due today";
  if (i.daysLeft === 1) return "Due tomorrow";
  if (i.daysLeft > 1) return `Due in ${i.daysLeft} days`;
  return `Overdue by ${pluralize(-i.daysLeft, "day")}`;
}

/* "✕" on a reminder hides it until tomorrow -------------------------------- */

const DISMISS_KEY = "totalio.emi-dismissed";

function readDismissed(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(DISMISS_KEY) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
}

function useDismissed() {
  const [map, setMap] = useState<Record<string, string>>({});
  useEffect(() => setMap(readDismissed()), []);
  const today = todayKey();
  const isHidden = (emiId: string, month: string) => map[`${emiId}:${month}`] === today;
  const hide = (emiId: string, month: string) => {
    // Only today's dismissals are worth keeping.
    const next = Object.fromEntries(Object.entries(readDismissed()).filter(([, d]) => d === today));
    next[`${emiId}:${month}`] = today;
    localStorage.setItem(DISMISS_KEY, JSON.stringify(next));
    setMap(next);
  };
  return { isHidden, hide };
}

/* Dashboard: reminder cards ------------------------------------------------- */

/** One card per EMI or bill whose reminder period has started (overdue first). ✕ hides it until tomorrow. */
export function EmiReminders({ className }: { className?: string }) {
  const { data } = useEmis();
  const { money, date } = useFormat();
  const [paying, setPaying] = useState<{ emi: Emi; month: string } | null>(null);
  const { isHidden, hide } = useDismissed();
  const today = todayKey();
  const list = useMemo(() => dueReminders(data ?? [], today), [data, today]).filter((r) => !isHidden(r.emi.id, r.item.month));
  if (!list.length && !paying) return null;
  return (
    <section aria-label="EMI and bill reminders" className={cn("space-y-2.5", className)}>
      {list.map(({ emi, item }) => {
        const overdue = item.state === "overdue";
        const K = KIND[emi.kind];
        return (
          <div
            key={`${emi.id}:${item.month}`}
            role="alert"
            className={cn(
              "flex min-w-0 items-center gap-3 rounded-2xl border p-3 shadow-sm animate-fade-in sm:gap-4 sm:p-4",
              overdue ? "border-destructive/30 bg-destructive/[0.06]" : "border-amber-500/30 bg-amber-500/[0.07]",
            )}
          >
            <span className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-xl", overdue ? "bg-destructive/10 text-destructive" : "bg-amber-500/15 text-amber-600 dark:text-amber-400")}>
              <AlarmClock className="h-5 w-5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold leading-tight">
                {emi.name} <span className="font-normal text-muted-foreground">· {K.one}</span>
              </p>
              <p className="mt-0.5 text-sm">
                <span className="tabular font-semibold">{money(emi.amount)}</span>
                <span className={cn("font-medium", overdue ? "text-destructive" : "text-amber-700 dark:text-amber-400")}> · {dueText(item)}</span>
                <span className="text-muted-foreground"> ({date(item.dueDate)})</span>
              </p>
            </div>
            <Button size="sm" className="h-10 shrink-0 rounded-full px-4" onClick={() => setPaying({ emi, month: item.month })}>
              <CheckCircle2 /> Paid
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              className="shrink-0 text-muted-foreground"
              aria-label={`Hide the ${emi.name} reminder until tomorrow`}
              title="Hide until tomorrow"
              onClick={() => hide(emi.id, item.month)}
            >
              <X />
            </Button>
          </div>
        );
      })}
      <PayDialog target={paying} onClose={() => setPaying(null)} />
    </section>
  );
}

/* Budgets page: EMIs & bills ---------------------------------------------------- */

export function EmiSection({ className }: { className?: string }) {
  const { data, isLoading, error } = useEmis();
  const { money } = useFormat();
  const today = todayKey();
  const [editing, setEditing] = useState<{ open: boolean; emi: Emi | null }>({ open: false, emi: null });
  const [paying, setPaying] = useState<{ emi: Emi; month: string } | null>(null);
  const [deleting, setDeleting] = useState<Emi | null>(null);
  const [undoing, setUndoing] = useState<{ emi: Emi; month: string } | null>(null);
  const [showDone, setShowDone] = useState(false);
  const save = useSaveEmi();
  const del = useDeleteEmi();
  const unpay = useUnpayEmi();

  const rows = useMemo(() => (data ?? []).map((emi) => ({ emi, s: emiSummary(emi, today) })), [data, today]);
  // Opened from the menu's "EMIs & bills" link: bring this section into view and ring it for a moment.
  const focused = useSectionFocus("emis", !isLoading);
  const active = rows.filter((r) => !r.s.completed).sort((a, b) => (a.s.current?.dueDate ?? "9").localeCompare(b.s.current?.dueDate ?? "9"));
  const done = rows.filter((r) => r.s.completed);
  const month = monthOf(today);
  const dueThisMonth = active.filter((r) => r.s.thisMonth).reduce((s, r) => s + r.emi.amount, 0);
  const paidThisMonth = rows.filter((r) => r.s.thisMonth?.state === "paid").reduce((s, r) => s + r.emi.amount, 0);

  const toggleClosed = async (emi: Emi) => {
    try {
      await save.mutateAsync({ ...toInput(emi), closed: !emi.closedAt, id: emi.id });
      toast.success(emi.closedAt ? `${emi.name} is active again` : `${emi.name} marked as finished`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <Card role="region" aria-label="EMIs and bills" id="emis" className={cn("min-w-0 scroll-mt-24 overflow-hidden", SECTION_RING_BASE, focused && SECTION_RING_ON, className)}>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0 border-b">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <CalendarClock className="h-5 w-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <CardTitle className="text-base">EMIs &amp; bills</CardTitle>
            <CardDescription>Fixed monthly payments. We remind you before each due date.</CardDescription>
          </div>
        </div>
        <Button onClick={() => setEditing({ open: true, emi: null })}>
          <Plus /> Add EMI or bill
        </Button>
      </CardHeader>

      {error ? (
        <p className="px-6 py-6 text-sm text-destructive">{errorMessage(error)}</p>
      ) : isLoading ? (
        <div className="space-y-2 p-4">
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      ) : !rows.length ? (
        <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
          <CalendarClock className="h-9 w-9 text-muted-foreground/60" />
          <p className="font-medium">No EMIs or bills yet</p>
          <p className="max-w-sm text-sm text-muted-foreground">Add a loan EMI, rent, insurance or any fixed monthly payment. It shows here every month and reminds you before the due date.</p>
        </div>
      ) : (
        <>
          {active.length > 0 && (
            <div className="grid grid-cols-2 gap-3 px-4 pt-4 sm:px-6">
              <div className="rounded-xl bg-muted/50 px-3 py-2.5">
                <p className="text-xs text-muted-foreground">Due in {monthLabel(month)}</p>
                <p className="tabular truncate text-lg font-semibold">{money(dueThisMonth)}</p>
              </div>
              <div className="rounded-xl bg-success/[0.08] px-3 py-2.5">
                <p className="text-xs text-muted-foreground">Paid so far</p>
                <p className="tabular truncate text-lg font-semibold text-success">{money(paidThisMonth)}</p>
              </div>
            </div>
          )}
          <ul className="space-y-2.5 p-4 sm:px-6">
            {active.map(({ emi, s }) => (
              <EmiRow
                key={emi.id}
                emi={emi}
                s={s}
                onPay={(m) => setPaying({ emi, month: m })}
                onEdit={() => setEditing({ open: true, emi })}
                onUndo={(m) => setUndoing({ emi, month: m })}
                onClose={() => toggleClosed(emi)}
                onDelete={() => setDeleting(emi)}
              />
            ))}
            {!active.length && <p className="py-4 text-center text-sm text-muted-foreground">All finished. Add a new EMI or bill when you have one.</p>}
          </ul>
          {done.length > 0 && (
            <div className="border-t px-4 pb-4 sm:px-6">
              <button type="button" onClick={() => setShowDone((v) => !v)} className="py-3 text-sm font-medium text-muted-foreground hover:text-foreground" aria-expanded={showDone}>
                {showDone ? "Hide" : "Show"} finished ({done.length})
              </button>
              {showDone && (
                <ul className="space-y-2.5">
                  {done.map(({ emi, s }) => (
                    <EmiRow
                      key={emi.id}
                      emi={emi}
                      s={s}
                      onPay={() => {}}
                      onEdit={() => setEditing({ open: true, emi })}
                      onUndo={(m) => setUndoing({ emi, month: m })}
                      onClose={() => toggleClosed(emi)}
                      onDelete={() => setDeleting(emi)}
                    />
                  ))}
                </ul>
              )}
            </div>
          )}
        </>
      )}

      <EmiDialog open={editing.open} emi={editing.emi} onClose={() => setEditing((e) => ({ ...e, open: false }))} />
      <PayDialog target={paying} onClose={() => setPaying(null)} />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete ${deleting?.name ?? ""}?`}
        description="It stops showing and reminding. Expenses already recorded for it stay in your expenses."
        loading={del.isPending}
        onConfirm={async () => {
          if (!deleting) return;
          await del.mutateAsync(deleting.id);
          toast.success("Deleted");
          setDeleting(null);
        }}
      />
      <ConfirmDialog
        open={!!undoing}
        onOpenChange={(o) => !o && setUndoing(null)}
        title={`Undo the ${undoing ? monthLabel(undoing.month, true) : ""} payment?`}
        description={
          undoing?.emi.payments.find((p) => p.month === undoing.month)?.expenseId
            ? `It will show as unpaid again, and the expense added for it (${money(undoing.emi.amount)}) is removed.`
            : "It will show as unpaid again."
        }
        confirmLabel="Undo payment"
        loading={unpay.isPending}
        onConfirm={async () => {
          if (!undoing) return;
          await unpay.mutateAsync({ emi: undoing.emi, month: undoing.month, removeExpense: true });
          toast.success("Payment undone");
          setUndoing(null);
        }}
      />
    </Card>
  );
}

function EmiRow({
  emi,
  s,
  onPay,
  onEdit,
  onUndo,
  onClose,
  onDelete,
}: {
  emi: Emi;
  s: ReturnType<typeof emiSummary>;
  onPay: (month: string) => void;
  onEdit: () => void;
  onUndo: (month: string) => void;
  onClose: () => void;
  onDelete: () => void;
}) {
  const { money, date } = useFormat();
  const K = KIND[emi.kind];
  const cur = s.current;
  const lastPaid = [...emi.payments].sort((a, b) => b.month.localeCompare(a.month))[0];
  const pct = s.totalCount ? Math.round((s.paidCount / s.totalCount) * 100) : null;
  const chip = s.completed ? (
    <Badge variant="success">{s.closed ? "Finished" : "Completed"}</Badge>
  ) : cur?.state === "overdue" ? (
    <Badge variant="destructive">{dueText(cur)}</Badge>
  ) : cur && (cur.state === "today" || cur.state === "reminder") ? (
    <Badge variant="warning">{dueText(cur)}</Badge>
  ) : s.thisMonth?.state === "paid" ? (
    <Badge variant="success">Paid for {monthLabel(s.thisMonth.month)}</Badge>
  ) : null;

  return (
    <li className={cn("rounded-2xl border bg-card p-3 shadow-sm sm:p-4", s.completed && "opacity-75")}>
      <div className="flex min-w-0 items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <K.icon className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="truncate font-semibold">{emi.name}</span>
            <span className="text-xs text-muted-foreground">{K.label}</span>
            {chip}
          </p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            <span className="tabular font-semibold text-foreground">{money(emi.amount)}</span> a month · due on the {ordinal(emi.dueDay)}
            {cur && !s.completed && cur.state === "later" ? ` · next ${date(cur.dueDate)}` : ""}
          </p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${emi.name}`} className="-mr-1 shrink-0">
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={onEdit}>
              <Pencil /> Edit{emi.kind === "EMI" ? " (months left, amount…)" : ""}
            </DropdownMenuItem>
            {lastPaid && (
              <DropdownMenuItem onSelect={() => onUndo(lastPaid.month)}>
                <Undo2 /> Undo {monthLabel(lastPaid.month, true)} payment
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onSelect={onClose}>
              {emi.closedAt ? (
                <>
                  <RotateCcw /> Reopen
                </>
              ) : (
                <>
                  <CheckCircle2 /> {emi.kind === "EMI" ? "Finished early (close it)" : "Stop this bill"}
                </>
              )}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onDelete} className="text-destructive focus:text-destructive">
              <Trash2 /> Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {emi.kind === "EMI" && s.totalCount !== null && (
        <div className="mt-3">
          <div className="h-2 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={`${emi.name}: instalments paid`} aria-valuemin={0} aria-valuemax={s.totalCount} aria-valuenow={s.paidCount}>
            <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-xs text-muted-foreground">
            <span>
              {s.paidCount} of {s.totalCount} paid
              {s.lastMonth ? ` · last EMI ${monthLabel(s.lastMonth, true)}` : ""}
            </span>
            {!s.completed && (
              <span>
                <span className="tabular font-medium text-foreground">{money(s.leftAmount ?? 0)}</span> left ({pluralize(s.remaining ?? 0, "month")})
              </span>
            )}
          </p>
        </div>
      )}

      {cur && !s.completed && cur.state !== "later" && (
        <Button className="mt-3 h-10 w-full rounded-full sm:w-auto" onClick={() => onPay(cur.month)}>
          <CheckCircle2 /> Mark {monthLabel(cur.month)} as paid
        </Button>
      )}
    </li>
  );
}

/* Add / edit -------------------------------------------------------------------- */

const toInput = (e: Emi): EmiInput => ({
  kind: e.kind,
  name: e.name,
  amount: e.amount,
  startMonth: e.startMonth,
  endMonth: e.endMonth,
  dueDay: e.dueDay,
  remindDays: e.remindDays,
  categoryId: e.categoryId,
  sourceType: e.sourceType,
  bankName: e.bankName,
  note: e.note,
  closed: !!e.closedAt,
});

const REMIND = [1, 3, 5, 7, 10];

export function EmiDialog({ open, emi, onClose }: { open: boolean; emi: Emi | null; onClose: () => void }) {
  const save = useSaveEmi();
  const { currency, money, date } = useFormat();
  const t = useTerms();
  const { data: categories } = useCategories();
  const normal = (categories ?? []).filter((c) => c.type === "NORMAL");
  const { fallback } = useMoneySources();
  const today = todayKey();
  const [monthsLeft, setMonthsLeft] = useState("");
  const blank = (): EmiInput => ({
    kind: "EMI",
    name: "",
    amount: "" as unknown as number,
    startMonth: firstMonthFor(5, today),
    endMonth: null,
    dueDay: 5,
    remindDays: 5,
    categoryId: null,
    sourceType: fallback.sourceType,
    bankName: fallback.bankName,
    note: "",
    closed: false,
  });
  const form = useForm<EmiInput, unknown, EmiValues>({ resolver: zodResolver(emiInputSchema), defaultValues: blank() });
  const err = form.formState.errors;

  useEffect(() => {
    if (!open) return;
    form.reset(emi ? toInput(emi) : blank());
    setMonthsLeft(emi && emi.kind === "EMI" ? String(emiSummary(emi, today).remaining ?? "") : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, emi?.id]);

  const kind = form.watch("kind") as EmiKind;
  const dueDay = Number(form.watch("dueDay")) || 1;
  const startMonth = form.watch("startMonth");
  const left = Math.floor(Number(monthsLeft));
  const validLeft = Number.isFinite(left) && left >= 1 && left <= 600;
  const endMonth = kind === "BILL" || !validLeft ? null : emi ? endMonthForRemaining({ ...emi, startMonth, dueDay }, left, today) : endMonthFor(startMonth, left);
  const startChoices = [monthOf(today), addMonths(monthOf(today), 1)];
  if (!startChoices.includes(startMonth)) startChoices.unshift(startMonth);

  // "Months left" isn't a form field: put the last month it gives into the form before the schema checks it.
  const onSubmit = (e?: BaseSyntheticEvent) => {
    form.setValue("endMonth", kind === "EMI" ? endMonth : null);
    form.clearErrors("endMonth");
    return submit(e);
  };
  const submit = form.handleSubmit(async (v) => {
    if (v.kind === "EMI" && !endMonth) {
      form.setError("endMonth", { message: "How many months are left? (1 or more)" });
      return;
    }
    try {
      await save.mutateAsync({ ...v, endMonth: v.kind === "EMI" ? endMonth : null, id: emi?.id });
      toast.success(emi ? "Saved" : `${v.name} added. We'll remind you before each due date.`);
      onClose();
    } catch (e) {
      form.setError("root", { message: errorMessage(e) });
    }
  });

  const source: MoneySource = { sourceType: (form.watch("sourceType") as "CASH" | "BANK") ?? "CASH", bankName: form.watch("bankName") ?? null };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="md">
        <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
          <DialogHeader>
            <DialogTitle>{emi ? `Edit ${emi.name}` : "Add an EMI or bill"}</DialogTitle>
            <DialogDescription className="sr-only">It shows every month in your budget and reminds you before the due date.</DialogDescription>
          </DialogHeader>
          <DialogBody className="grid grid-cols-1 gap-4 pb-5 sm:grid-cols-2 [&>*]:min-w-0">
            <div className="grid grid-cols-2 gap-2 sm:col-span-2" role="radiogroup" aria-label="Type">
              {(["EMI", "BILL"] as const).map((k) => {
                const K = KIND[k];
                return (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={kind === k}
                    disabled={!!emi && emi.kind !== k}
                    onClick={() => form.setValue("kind", k, { shouldDirty: true })}
                    className={cn(
                      "flex h-14 flex-col items-center justify-center rounded-xl border text-sm font-medium transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40",
                      kind === k && "border-primary bg-primary/10 text-primary hover:bg-primary/10",
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <K.icon className="h-4 w-4" /> {K.label}
                    </span>
                    <span className="text-[11px] font-normal text-muted-foreground">{k === "EMI" ? "Ends after some months" : "Rent, insurance… no end"}</span>
                  </button>
                );
              })}
            </div>
            <Field label="Name" htmlFor="emi-name" error={err.name?.message} required className="sm:col-span-2">
              <Input id="emi-name" placeholder={kind === "EMI" ? "e.g. Bike loan" : "e.g. House rent"} maxLength={60} autoComplete="off" aria-invalid={!!err.name} {...form.register("name")} />
            </Field>
            <Field label="Amount each month" htmlFor="emi-amount" error={err.amount?.message} required>
              <MoneyInput id="emi-amount" currencySymbol={currency.symbol} placeholder="0.00" aria-invalid={!!err.amount} {...form.register("amount")} />
            </Field>
            <Field label="Due on" htmlFor="emi-day" error={err.dueDay?.message} required hint="Day of every month">
              <Select value={String(dueDay)} onValueChange={(v) => form.setValue("dueDay", Number(v), { shouldDirty: true })}>
                <SelectTrigger id="emi-day">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                    <SelectItem key={d} value={String(d)}>
                      {ordinal(d)} of the month
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            {kind === "EMI" && (
              <Field label={emi ? "Months left to pay" : "How many months left?"} htmlFor="emi-left" error={err.endMonth?.message} required>
                <Input
                  id="emi-left"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={600}
                  placeholder="e.g. 6"
                  value={monthsLeft}
                  onChange={(e) => {
                    setMonthsLeft(e.target.value);
                    form.clearErrors("endMonth");
                  }}
                  aria-invalid={!!err.endMonth}
                />
              </Field>
            )}
            {!emi && (
              <Field label="First payment" htmlFor="emi-start">
                <Select value={startMonth} onValueChange={(v) => form.setValue("startMonth", v, { shouldDirty: true })}>
                  <SelectTrigger id="emi-start">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {startChoices.map((m) => (
                      <SelectItem key={m} value={m}>
                        {monthLabel(m, true)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            )}
            <Field label="Remind me" htmlFor="emi-remind" hint="Counting the due day">
              <Select value={String(form.watch("remindDays"))} onValueChange={(v) => form.setValue("remindDays", Number(v), { shouldDirty: true })}>
                <SelectTrigger id="emi-remind">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {REMIND.map((d) => (
                    <SelectItem key={d} value={String(d)}>
                      {d === 1 ? "On the due day only" : `${d} days`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label={`Record payments in (${t.category})`} htmlFor="emi-cat" hint="When you tap Paid, the expense goes here">
              <CategorySelect id="emi-cat" categories={normal} value={form.watch("categoryId")} onChange={(id) => form.setValue("categoryId", id, { shouldDirty: true })} placeholder="Choose later" />
            </Field>
            <Field label="Usually paid from" htmlFor="emi-src">
              <SourceSelect
                id="emi-src"
                value={source}
                onChange={(s) => {
                  form.setValue("sourceType", s.sourceType, { shouldDirty: true });
                  form.setValue("bankName", s.bankName, { shouldDirty: true });
                }}
              />
            </Field>
            <Field label="Note" htmlFor="emi-note" error={err.note?.message} className="sm:col-span-2">
              <Textarea id="emi-note" rows={2} placeholder="Optional, e.g. loan number" maxLength={500} {...form.register("note")} />
            </Field>
            {(kind === "BILL" || endMonth) && (
              <p className="rounded-xl bg-primary/[0.07] px-3 py-2.5 text-sm sm:col-span-2" aria-live="polite">
                {kind === "EMI" && endMonth ? (
                  <>
                    First due <b>{date(dueDateOf(startMonth, dueDay))}</b>
                    {" "}· last EMI <b>{monthLabel(endMonth, true)}</b>
                    {validLeft && Number(form.watch("amount")) > 0 ? <> · {money(left * Number(form.watch("amount")))} in total</> : null}
                  </>
                ) : (
                  <>Repeats every month on the {ordinal(dueDay)} until you stop it.</>
                )}
              </p>
            )}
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
              {emi ? "Save changes" : "Add"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* Paid -------------------------------------------------------------------------- */

/**
 * "Paid": the amount, the date, and whether to add it as an expense (taken
 * from the chosen account), or just tick it off because it's already recorded.
 */
export function PayDialog({ target, onClose }: { target: { emi: Emi; month: string } | null; onClose: () => void }) {
  const pay = usePayEmi();
  const { currency, money } = useFormat();
  const t = useTerms();
  const { data: categories } = useCategories();
  const normal = (categories ?? []).filter((c) => c.type === "NORMAL");
  const [amount, setAmount] = useState("");
  const [paidOn, setPaidOn] = useState(todayKey());
  const [record, setRecord] = useState(true);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [source, setSource] = useState<MoneySource>({ sourceType: "CASH", bankName: null });
  const [error, setError] = useState<string | null>(null);
  const emi = target?.emi ?? null;

  useEffect(() => {
    if (!target) return;
    setAmount(String(target.emi.amount));
    setPaidOn(todayKey());
    setRecord(true);
    setCategoryId(target.emi.categoryId);
    setSource({ sourceType: target.emi.sourceType, bankName: target.emi.bankName });
    setError(null);
  }, [target]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target || !emi) return;
    const n = Number(amount);
    if (record && !(n > 0)) return setError("Enter the amount you paid.");
    if (record && !categoryId) return setError(`Pick the ${t.category} to record it in.`);
    try {
      await pay.mutateAsync({
        emi,
        input: { month: target.month, paidOn, record, amount: record ? n : undefined, categoryId, sourceType: source.sourceType, bankName: source.bankName },
      });
      toast.success(record ? `${emi.name}: ${money(n)} paid and added to your expenses` : `${emi.name} marked as paid`);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="sm">
        <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
          <DialogHeader>
            <DialogTitle>Paid {emi?.name}?</DialogTitle>
            <DialogDescription>{target ? `${monthLabel(target.month, true)} · ${emi ? money(emi.amount) : ""}` : ""}</DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-4 pb-5">
            <div className="grid grid-cols-1 gap-2" role="radiogroup" aria-label="Add as an expense?">
              {[
                { v: true, title: "Yes, add it to my expenses", sub: "The money is taken from the account below" },
                { v: false, title: "I already added this expense", sub: "Only mark this month as paid" },
              ].map((o) => (
                <button
                  key={String(o.v)}
                  type="button"
                  role="radio"
                  aria-checked={record === o.v}
                  onClick={() => setRecord(o.v)}
                  className={cn(
                    "rounded-xl border px-3.5 py-2.5 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    record === o.v && "border-primary bg-primary/10 hover:bg-primary/10",
                  )}
                >
                  <span className={cn("block text-sm font-semibold", record === o.v && "text-primary")}>{o.title}</span>
                  <span className="block text-xs text-muted-foreground">{o.sub}</span>
                </button>
              ))}
            </div>
            {record && (
              <div className="grid grid-cols-2 gap-3 [&>*]:min-w-0">
                <Field label="Amount paid" htmlFor="pay-amount" required>
                  <MoneyInput id="pay-amount" currencySymbol={currency.symbol} value={amount} onChange={(e) => setAmount(e.target.value)} />
                </Field>
                <Field label="Paid on" htmlFor="pay-date" required>
                  <DateField id="pay-date" max={todayKey()} value={paidOn} onChange={setPaidOn} />
                </Field>
                <Field label={t.Category} htmlFor="pay-cat" required className="col-span-2">
                  <CategorySelect id="pay-cat" categories={normal} value={categoryId} onChange={setCategoryId} />
                </Field>
                <Field label="Paid from" htmlFor="pay-src" className="col-span-2">
                  <SourceSelect id="pay-src" value={source} onChange={setSource} />
                </Field>
              </div>
            )}
            {error && (
              <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                {error}
              </p>
            )}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={pay.isPending}>
              <CheckCircle2 /> Paid
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
