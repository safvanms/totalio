"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowDownLeft, ArrowUpRight, ChevronRight, MoreHorizontal, Pencil, PiggyBank, Plus, Trash2 } from "lucide-react";
import { DateField } from "@/components/shared/date-field";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle, Field, Input, Skeleton, Switch, Textarea } from "@/components/ui/primitives";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/overlays";
import { CategoryIcon } from "@/components/shared/common";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { SourceIcon, useMoneySources } from "@/components/cash/source-fields";
import { useCash, useCategories, useDeleteCash, useDeleteSaving, useImportSavingsCategory, useMoveSaving, useSaveSaving, useSaveSettings, useSavings } from "@/hooks/use-data";
import { useFormat, useSettings } from "@/hooks/use-settings";
import { errorMessage } from "@/lib/api-client";
import { todayKey } from "@/lib/dates";
import { monthLabel, monthOf } from "@/lib/budget";
import { monthsUntil, oldSavingsCategory, progressLine, SAVING_LOOKS, savingProgress, savingRows, savingsSummary, type SavingDirection, type SavingProgress, savingMilestone, savingMilestoneText } from "@/lib/savings";
import { sourceLabel, toOption, type MoneySource } from "@/lib/sources";
import type { CashEntry, Category, Saving } from "@/lib/types";
import { cn, pluralize } from "@/lib/utils";
import { SECTION_RING_BASE, SECTION_RING_ON, useSectionFocus } from "@/hooks/use-section-focus";

/**
 * Budgets page: money set aside. Putting money in takes it out of an account
 * (so the balance is honest) without ever counting as spending.
 */
export function SavingsSection({ className }: { className?: string }) {
  const { data: savings, isLoading, error } = useSavings();
  const { data: cash } = useCash();
  const { data: categories } = useCategories();
  const settings = useSettings();
  const saveSettings = useSaveSettings();
  const { money } = useFormat();
  const today = todayKey();
  const [editing, setEditing] = useState<{ open: boolean; saving: Saving | null }>({ open: false, saving: null });
  const [openId, setOpenId] = useState<string | null>(null);

  const rows = useMemo(() => (cash ?? []) as CashEntry[], [cash]);
  const list = useMemo(
    () => [...(savings ?? [])].map((s) => ({ s, p: savingProgress(s, rows, today) })).sort((a, b) => Number(a.p.reached) - Number(b.p.reached) || a.s.createdAt.localeCompare(b.s.createdAt)),
    [savings, rows, today],
  );
  const sum = useMemo(() => savingsSummary(savings ?? [], rows, today), [savings, rows, today]);
  const old = oldSavingsCategory(categories);
  const open = (savings ?? []).find((s) => s.id === openId) ?? null;
  const hold = settings.dashboard.holdSavings;

  // Opened from the menu's "Savings" link: bring this section into view and ring it for a moment.
  const focused = useSectionFocus("savings", !isLoading);

  return (
    <Card role="region" aria-label="Savings" id="savings" className={cn("min-w-0 scroll-mt-24 overflow-hidden", SECTION_RING_BASE, focused && SECTION_RING_ON, className)}>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0 border-b">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <PiggyBank className="h-5 w-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <CardTitle className="text-base">Savings</CardTitle>
            <CardDescription>Money you set aside. It leaves your balance but never counts as spending.</CardDescription>
          </div>
        </div>
        <Button onClick={() => setEditing({ open: true, saving: null })}>
          <Plus /> New savings
        </Button>
      </CardHeader>

      {old && <OldCategoryBanner category={old} savings={savings ?? []} className="mx-4 mt-4 sm:mx-6" />}

      {error ? (
        <p className="px-6 py-6 text-sm text-destructive">{errorMessage(error)}</p>
      ) : isLoading ? (
        <div className="space-y-2 p-4">
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      ) : !list.length ? (
        <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
          <PiggyBank className="h-9 w-9 text-muted-foreground/60" />
          <p className="font-medium">No savings yet</p>
          <p className="max-w-sm text-sm text-muted-foreground">Start one for an emergency fund, a trip, a bike or anything you&apos;re saving for. Set how much you want and by when, and we work out what to put in each month.</p>
        </div>
      ) : (
        <>
          <div className="px-4 pt-4 sm:px-6">
            <div className="rounded-2xl bg-success/[0.08] px-3 py-5 text-center">
              <p className="text-sm font-medium text-muted-foreground">In savings</p>
              <p className="tabular mt-1 truncate text-3xl font-bold tracking-tight text-success sm:text-4xl">{money(sum.total)}</p>
              <p className="tabular mt-1.5 truncate text-xs text-muted-foreground">
                <span className="font-semibold text-foreground">{money(sum.monthSaved)}</span>
                {sum.monthGoal > 0 && <> of {money(sum.monthGoal)}</>} saved in {monthLabel(monthOf(today))}
              </p>
              {sum.monthGoal > 0 && (
                <span className="mx-auto mt-2 block h-1.5 max-w-[12rem] overflow-hidden rounded-full bg-success/15" aria-hidden>
                  <span className="block h-full rounded-full bg-success" style={{ width: `${Math.min(100, (sum.monthSaved / sum.monthGoal) * 100)}%` }} />
                </span>
              )}
            </div>
          </div>
          {sum.monthGoal > 0 && (
            <label className="mx-4 mt-3 flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-2.5 sm:mx-6">
              <span className="min-w-0">
                <span className="block text-sm font-medium">Keep it out of daily spending</span>
                <span className="block text-xs text-muted-foreground">
                  {sum.monthLeft > 0 ? `${money(sum.monthLeft)} still to save this month is held back from what you can spend each day.` : "This month's savings are done."}
                </span>
              </span>
              <Switch
                checked={hold}
                disabled={saveSettings.isPending}
                onCheckedChange={(v) => saveSettings.mutate({ ...settings, dashboard: { ...settings.dashboard, holdSavings: v } })}
                aria-label="Keep this month's savings out of daily spending"
              />
            </label>
          )}
          <ul className="grid grid-cols-1 gap-2.5 p-4 sm:grid-cols-2 sm:gap-3 sm:px-6 xl:grid-cols-3">
            {list.map(({ s, p }) => (
              <SavingCard key={s.id} s={s} p={p} onOpen={() => setOpenId(s.id)} />
            ))}
          </ul>
        </>
      )}

      <SavingDialog open={editing.open} saving={editing.saving} onClose={() => setEditing((e) => ({ ...e, open: false }))} />
      <SavingSheet saving={open} cash={rows} onClose={() => setOpenId(null)} onEdit={(s) => setEditing({ open: true, saving: s })} />
    </Card>
  );
}

function SavingCard({ s, p, onOpen }: { s: Saving; p: SavingProgress; onOpen: () => void }) {
  const { money } = useFormat();
  return (
    <li className="min-w-0">
      <button
        type="button"
        onClick={onOpen}
        className="group flex w-full min-w-0 items-center gap-3 rounded-2xl border bg-card p-3 text-left shadow-sm transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-3.5"
      >
        <CategoryIcon icon={s.icon} color={s.color} size="md" className="h-11 w-11" />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className="truncate font-semibold leading-tight" title={s.name}>
              {s.name}
            </span>
            <span className="tabular shrink-0 text-sm font-bold">{money(p.saved)}</span>
          </span>
          {p.target !== null && (
            <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
              <span className="block h-full rounded-full" style={{ width: `${p.share * 100}%`, backgroundColor: s.color }} />
            </span>
          )}
          <span className={cn("mt-1 block truncate text-xs text-muted-foreground", p.reached && "font-medium text-success", p.late && "text-warning")}>
            {p.target !== null && !p.reached ? `${Math.round(p.share * 100)}% of ${money(p.target)} · ` : ""}
            {progressLine(p, money)}
          </span>
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
      </button>
    </li>
  );
}

/* One Savings: numbers, put in / take out, history ----------------------- */

function SavingSheet({ saving, cash, onClose, onEdit }: { saving: Saving | null; cash: CashEntry[]; onClose: () => void; onEdit: (s: Saving) => void }) {
  const { money, date } = useFormat();
  const today = todayKey();
  const [moving, setMoving] = useState<SavingDirection | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [removing, setRemoving] = useState<CashEntry | null>(null);
  const del = useDeleteSaving();
  const delRow = useDeleteCash();
  // Kept while closing, so the dialog doesn't go blank as it animates out.
  const [shown, setShown] = useState<Saving | null>(saving);
  useEffect(() => {
    if (saving) setShown(saving);
  }, [saving]);
  const s = saving ?? shown;
  if (!s) return null;
  const p = savingProgress(s, cash, today);
  const history = savingRows(cash, s.id);

  return (
    <>
      <Dialog open={!!saving} onOpenChange={(o) => !o && onClose()}>
        <DialogContent size="md">
          <DialogHeader>
            <div className="flex items-center gap-3 pr-8">
              <CategoryIcon icon={s.icon} color={s.color} size="lg" />
              <div className="min-w-0">
                <DialogTitle className="truncate">{s.name}</DialogTitle>
                <DialogDescription>{s.note || (s.target ? `Saving for ${money(s.target)}${s.targetDate ? ` by ${date(s.targetDate)}` : ""}` : "Money set aside")}</DialogDescription>
              </div>
            </div>
          </DialogHeader>
          <DialogBody className="space-y-4 pb-5">
            <div className="rounded-2xl bg-success/[0.08] p-4">
              <p className="text-xs text-muted-foreground">In it now</p>
              <p className="tabular text-3xl font-bold text-success">{money(p.saved)}</p>
              {p.target !== null && (
                <>
                  <span className="mt-2 block h-2 overflow-hidden rounded-full bg-background/80" aria-hidden>
                    <span className="block h-full rounded-full" style={{ width: `${p.share * 100}%`, backgroundColor: s.color }} />
                  </span>
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    {Math.round(p.share * 100)}% of {money(p.target)}
                    {p.reached ? " · target reached" : ` · ${money(p.toGo)} to go`}
                  </p>
                </>
              )}
            </div>
            <dl className="grid grid-cols-3 gap-2 text-center">
              <Stat label="This month" value={money(p.savedThisMonth)} />
              <Stat label="Monthly" value={p.perMonth > 0 ? money(p.perMonth) : "—"} />
              <Stat label={p.monthsLeft !== null ? "Months left" : "Target date"} value={p.monthsLeft !== null ? String(p.monthsLeft) : "—"} />
            </dl>
            {!p.reached && p.perMonth > 0 && (
              <p className="rounded-xl bg-muted/60 px-3 py-2.5 text-sm">
                {p.monthLeft > 0 ? (
                  <>
                    Put in <b className="tabular">{money(p.monthLeft)}</b> more this month{s.monthly ? "" : " to reach it on time"}.
                  </>
                ) : (
                  "You've put in this month's amount. Well done!"
                )}
              </p>
            )}
            <div className="grid grid-cols-2 gap-2">
              <Button size="lg" onClick={() => setMoving("IN")}>
                <ArrowDownLeft /> Add money
              </Button>
              <Button size="lg" variant="outline" onClick={() => setMoving("OUT")} disabled={p.saved <= 0}>
                <ArrowUpRight /> Take out
              </Button>
            </div>

            <section aria-label="History">
              <h3 className="mb-2 text-sm font-semibold">History</h3>
              {!history.length ? (
                <p className="rounded-xl border border-dashed px-3 py-4 text-center text-sm text-muted-foreground">Nothing put in yet.</p>
              ) : (
                <ul className="divide-y rounded-xl border">
                  {history.map((r) => {
                    const into = r.amount < 0;
                    return (
                      <li key={r.id} className="flex items-center gap-3 px-3 py-2.5">
                        <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", into ? "bg-success/10 text-success" : "bg-muted text-muted-foreground")}>
                          {into ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{r.note || (into ? "Put in" : "Taken out")}</p>
                          <p className="truncate text-xs text-muted-foreground">
                            {date(r.startDate)} · {into ? "from" : "to"} {sourceLabel(r)}
                          </p>
                        </div>
                        <span className={cn("tabular shrink-0 text-sm font-semibold", into ? "text-success" : "text-muted-foreground")}>
                          {into ? "+" : "−"}
                          {money(Math.abs(r.amount))}
                        </span>
                        <Button variant="ghost" size="icon-sm" aria-label="Delete this entry" className="-mr-1" onClick={() => setRemoving(r)}>
                          <Trash2 />
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </DialogBody>
          <DialogFooter className="justify-between">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" aria-label="More actions">
                  <MoreHorizontal /> More
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuItem onSelect={() => onEdit(s)}>
                  <Pencil /> Edit
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setDeleting(true)} className="text-destructive focus:text-destructive">
                  <Trash2 /> Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button variant="outline" onClick={onClose}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <MoveDialog saving={s} saved={p.saved} direction={moving} onClose={() => setMoving(null)} />
      <ConfirmDialog
        open={deleting}
        onOpenChange={(o) => !o && setDeleting(false)}
        title={`Delete ${s.name}?`}
        description={p.saved > 0 ? `${money(p.saved)} in it goes back to the accounts it came from, and its history is removed.` : "It and its history are removed."}
        loading={del.isPending}
        onConfirm={async () => {
          await del.mutateAsync(s.id);
          toast.success("Deleted");
          setDeleting(false);
          onClose();
        }}
      />
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title="Delete this entry?"
        description={removing ? (removing.amount < 0 ? `${money(-removing.amount)} goes back to ${sourceLabel(removing)}.` : `${money(removing.amount)} goes back into ${s.name}.`) : ""}
        loading={delRow.isPending}
        onConfirm={async () => {
          if (!removing) return;
          await delRow.mutateAsync(removing.id);
          toast.success("Entry deleted");
          setRemoving(null);
        }}
      />
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border px-2 py-2">
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
      <dd className="tabular truncate text-sm font-semibold">{value}</dd>
    </div>
  );
}

/* Add money / take out ---------------------------------------------------- */

function MoveDialog({ saving, saved, direction, onClose }: { saving: Saving; saved: number; direction: SavingDirection | null; onClose: () => void }) {
  const move = useMoveSaving();
  const { money } = useFormat();
  const { options, fallback } = useMoneySources();
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayKey());
  const [note, setNote] = useState("");
  const [source, setSource] = useState<MoneySource>({ sourceType: "CASH", bankName: null });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!direction) return;
    setAmount("");
    setDate(todayKey());
    setNote("");
    setSource({ sourceType: fallback.sourceType, bankName: fallback.bankName });
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [direction]);

  if (!direction) return null;
  const into = direction === "IN";
  const n = Number(amount);
  const accounts = options.length ? options : [toOption(null)];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!(n > 0)) return setError("Enter the amount.");
    if (!into && Math.round(n * 100) > Math.round(saved * 100)) return setError(`Only ${money(saved)} is in ${saving.name}.`);
    try {
      await move.mutateAsync({ saving, input: { direction, amount: n, date, note, sourceType: source.sourceType, bankName: source.bankName } });
      // Passing 25 / 50 / 75 % of the target, or reaching it: celebrate it.
      const milestone = into ? savingMilestone(saved, saved + n, saving.target) : null;
      if (milestone && saving.target) {
        const t = savingMilestoneText(milestone, saving.name, saved + n, saving.target, money);
        toast.success(t.title, { description: t.body, duration: 6000 });
      } else toast.success(into ? `${money(n)} put into ${saving.name}` : `${money(n)} taken out of ${saving.name}`);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Dialog open={!!direction} onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="sm" popup>
        <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
          <DialogHeader>
            <DialogTitle>
              {into ? "Add money" : "Take out"} · {saving.name}
            </DialogTitle>
            <DialogDescription className={into ? "sr-only" : undefined}>{into ? "Moves money from your account into this savings. It isn't an expense." : `${money(saved)} is in it now.`}</DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-4 pb-5">
            <Field label="Amount" htmlFor="saving-amount" required>
              <Input id="saving-amount" autoFocus inputMode="decimal" type="number" step="0.01" min="0" className="tabular h-14 text-2xl font-bold" placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </Field>
            <div className="space-y-2">
              <p className="text-sm font-medium">{into ? "Take it from" : "Put it back into"}</p>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={into ? "Take it from" : "Put it back into"}>
                {accounts.map((o) => {
                  const active = toOption(source).key === o.key;
                  return (
                    <button
                      key={o.key}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setSource({ sourceType: o.sourceType, bankName: o.bankName })}
                      className={cn(
                        "flex h-10 items-center gap-2 rounded-full border px-3.5 text-sm font-medium transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        active && "border-primary bg-primary/10 text-primary hover:bg-primary/10",
                      )}
                    >
                      <SourceIcon source={o} className="h-4 w-4" /> {o.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <Field label="Date" htmlFor="saving-date">
              <DateField id="saving-date" max={todayKey()} value={date} onChange={setDate} />
            </Field>
            <Field label="Description" htmlFor="saving-note" hint="Optional">
              <Textarea id="saving-note" rows={2} placeholder={into ? "e.g. From salary, monthly saving" : "e.g. Hospital bill, bought the bike"} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
            {n > 0 && (
              <p className="rounded-xl bg-muted/60 px-3 py-2.5 text-sm font-medium" aria-live="polite">
                {into ? `${money(n)} leaves ${sourceLabel(source)}. ${saving.name} will have ${money(saved + n)}.` : `${money(n)} goes back to ${sourceLabel(source)}. ${saving.name} will have ${money(Math.max(0, saved - n))}.`}
              </p>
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
            <Button type="submit" size="lg" loading={move.isPending}>
              {into ? "Add money" : "Take out"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* New / edit ---------------------------------------------------------------- */

export function SavingDialog({ open, saving, onClose }: { open: boolean; saving: Saving | null; onClose: () => void }) {
  const save = useSaveSaving();
  const { money } = useFormat();
  const [name, setName] = useState("");
  const [look, setLook] = useState(SAVING_LOOKS[0]);
  const [target, setTarget] = useState("");
  const [targetDate, setTargetDate] = useState("");
  const [monthly, setMonthly] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(saving?.name ?? "");
    setLook(SAVING_LOOKS.find((l) => l.icon === saving?.icon) ?? (saving ? { icon: saving.icon, color: saving.color, label: "" } : SAVING_LOOKS[0]));
    setTarget(saving?.target ? String(saving.target) : "");
    setTargetDate(saving?.targetDate ?? "");
    setMonthly(saving?.monthly ? String(saving.monthly) : "");
    setNote(saving?.note ?? "");
    setError(null);
  }, [open, saving]);

  const t = Number(target);
  const m = Number(monthly);
  const months = targetDate && t > 0 ? monthsUntil(todayKey(), targetDate) : 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError("Give it a name, e.g. Emergency fund.");
    if (targetDate && targetDate < todayKey()) return setError("Pick a target date in the future.");
    try {
      await save.mutateAsync({ id: saving?.id, name, icon: look.icon, color: look.color, target: t > 0 ? t : null, targetDate: targetDate || null, monthly: m > 0 ? m : null, note });
      toast.success(saving ? "Saved" : `${name.trim()} started`);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="sm" popup>
        <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
          <DialogHeader>
            <DialogTitle>{saving ? `Edit ${saving.name}` : "New savings"}</DialogTitle>
            <DialogDescription className="sr-only">What are you saving for?</DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-4 pb-5">
            <Field label="Name" htmlFor="saving-name" required>
              <Input id="saving-name" className="h-12 text-base" placeholder="e.g. Emergency fund, Goa trip" maxLength={60} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <div className="space-y-2">
              <p className="text-sm font-medium">Icon</p>
              <div className="grid grid-cols-6 gap-2" role="radiogroup" aria-label="Icon">
                {SAVING_LOOKS.map((l) => (
                  <button
                    key={l.icon}
                    type="button"
                    role="radio"
                    aria-checked={look.icon === l.icon}
                    aria-label={l.label}
                    title={l.label}
                    onClick={() => setLook(l)}
                    className={cn("flex items-center justify-center rounded-xl p-1 ring-offset-2 ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", look.icon === l.icon && "ring-2 ring-primary")}
                  >
                    <CategoryIcon icon={l.icon} color={l.color} size="md" />
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 [&>*]:min-w-0">
              <Field label="Target amount" htmlFor="saving-target" hint="Optional">
                <Input id="saving-target" inputMode="decimal" type="number" step="0.01" min="0" className="tabular h-12 text-base" placeholder="e.g. 50000" value={target} onChange={(e) => setTarget(e.target.value)} />
              </Field>
              <Field label="By" htmlFor="saving-by" hint="Optional">
                <DateField id="saving-by" min={todayKey()} value={targetDate} onChange={setTargetDate} clearable placeholder="Any time" />
              </Field>
            </div>
            <Field
              label="Put in every month"
              htmlFor="saving-monthly"
              hint={months && !(m > 0) ? `About ${money(Math.ceil(t / months))} a month reaches it on time` : "Optional"}
            >
              <Input id="saving-monthly" inputMode="decimal" type="number" step="0.01" min="0" className="tabular h-12 text-base" placeholder={months ? String(Math.ceil(t / months)) : "e.g. 2000"} value={monthly} onChange={(e) => setMonthly(e.target.value)} />
            </Field>
            <Field label="Note" htmlFor="saving-note-text" hint="Optional">
              <Textarea id="saving-note-text" rows={2} placeholder="e.g. 6 months of expenses" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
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
            <Button type="submit" size="lg" loading={save.isPending}>
              {saving ? "Save" : "Start saving"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* The old "Savings" expense category ----------------------------------------- */

function OldCategoryBanner({ category, savings, className }: { category: Category; savings: Saving[]; className?: string }) {
  const { money } = useFormat();
  const save = useSaveSaving();
  const move = useImportSavingsCategory();
  const [asking, setAsking] = useState(false);
  const count = category.expenseCount ?? 0;
  const target = savings.find((s) => s.name.trim().toLowerCase() === "savings") ?? null;

  const run = async () => {
    try {
      const into = target ?? (await save.mutateAsync({ name: "Savings", icon: "piggy-bank", color: "#008a17", target: null, targetDate: null, monthly: null, note: null }));
      const r = await move.mutateAsync({ saving: into, categoryId: category.id });
      toast.success(r.moved ? `${pluralize(r.moved, "entry", "entries")} moved into Savings` : "The old Savings category was removed");
      setAsking(false);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <div className={cn("flex flex-wrap items-center gap-3 rounded-2xl border border-primary/30 bg-primary/[0.04] p-3", className)}>
      <CategoryIcon icon={category.icon} color={category.color} size="md" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">You have a &ldquo;{category.name}&rdquo; expense category</p>
        <p className="text-xs text-muted-foreground">
          {count ? `${pluralize(count, "entry", "entries")} (${money(category.total ?? 0)}) count as spending today. ` : ""}Move {count ? "them" : "it"} here so savings stop counting as expenses.
        </p>
      </div>
      <Button size="sm" onClick={() => setAsking(true)}>
        Move to Savings
      </Button>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={`Move "${category.name}" into Savings?`}
        description={`${count ? `Its ${pluralize(count, "entry", "entries")} become money put into Savings, on the same dates and from the same accounts. ` : ""}Your balances stay the same; they just stop counting as spending. The "${category.name}" category and any budget on it are then deleted.`}
        confirmLabel="Move to Savings"
        destructive={false}
        loading={save.isPending || move.isPending}
        onConfirm={run}
      />
    </div>
  );
}
