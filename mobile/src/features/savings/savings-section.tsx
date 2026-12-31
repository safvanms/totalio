import * as React from "react";
import { Pressable, View } from "react-native";
import { ArrowDownLeft, ArrowUpRight, ChevronRight, Pencil, PiggyBank, Plus, Trash2 } from "lucide-react-native";
import { Button, Card, CardDescription, CardTitle, Dialog, Field, Icon, Input, Skeleton, Switch, Text, Textarea, confirm, toast } from "~/components/ui";
import { CategoryIcon } from "~/components/shared/common";
import { DateField } from "~/components/shared/date-field";
import { useCash, useCategories, useDeleteCash, useDeleteSaving, useImportSavingsCategory, useMoveSaving, useSaveSaving, useSaveSettings, useSavings } from "~/hooks/use-data";
import { useFormat, useSettings } from "~/hooks/use-settings";
import { errorMessage } from "~/lib/api";
import { cn, pluralize } from "~/lib/utils";
import { ActionSheet, FormAlert, Meter, cleanAmount, useOpenSession } from "~/features/cash/kit";
import { SourceIcon } from "~/features/cash/source-fields";
import { useMoneySources } from "~/features/cash/source-style";
import { ExpenseDateInput } from "~/features/expenses/parts";
import { todayKey } from "@/lib/dates";
import { monthLabel, monthOf } from "@/lib/budget";
import { monthsUntil, oldSavingsCategory, progressLine, SAVING_LOOKS, savingProgress, savingRows, savingsSummary, type SavingDirection, type SavingProgress, savingMilestone, savingMilestoneText } from "@/lib/savings";
import { sourceLabel, toOption, type MoneySource } from "@/lib/sources";
import type { CashEntry, Category, Saving } from "@/lib/types";
import { Motion } from "~/components/ui/motion";

/*
 * Savings (every plan), as on the website (src/components/savings/savings-section.tsx):
 * money set aside. Putting money in takes it out of an account (so the
 * balance is honest) without ever counting as spending.
 */

export function SavingsSection({ className }: { className?: string }) {
  const { data: savings, isLoading, error } = useSavings();
  const { data: cash } = useCash();
  const { data: categories } = useCategories();
  const settings = useSettings();
  const saveSettings = useSaveSettings();
  const { money } = useFormat();
  const today = todayKey();
  const [editing, setEditing] = React.useState<{ open: boolean; saving: Saving | null }>({ open: false, saving: null });
  const [openId, setOpenId] = React.useState<string | null>(null);

  const rows = React.useMemo(() => cash ?? [], [cash]);
  const list = React.useMemo(
    () => [...(savings ?? [])].map((s) => ({ s, p: savingProgress(s, rows, today) })).sort((a, b) => Number(a.p.reached) - Number(b.p.reached) || a.s.createdAt.localeCompare(b.s.createdAt)),
    [savings, rows, today],
  );
  const sum = React.useMemo(() => savingsSummary(savings ?? [], rows, today), [savings, rows, today]);
  const old = oldSavingsCategory(categories);
  const open = (savings ?? []).find((s) => s.id === openId) ?? null;

  return (
    <Card className={cn("overflow-hidden", className)}>
      <View className="gap-3 border-b border-border p-4">
        <View className="flex-row items-center gap-3">
          <View className="h-10 w-10 items-center justify-center rounded-xl bg-primary/10">
            <Icon as={PiggyBank} size={20} className="text-primary" />
          </View>
          <View className="min-w-0 flex-1">
            <CardTitle>Savings</CardTitle>
            <CardDescription className="mt-0.5">Money you set aside. It leaves your balance but never counts as spending.</CardDescription>
          </View>
        </View>
        <Button icon={Plus} onPress={() => setEditing({ open: true, saving: null })}>
          New savings
        </Button>
      </View>

      {old && <OldCategoryBanner category={old} savings={savings ?? []} />}

      {error ? (
        <Text className="px-4 py-6 text-sm text-destructive">{errorMessage(error)}</Text>
      ) : isLoading ? (
        <View className="gap-2 p-4">
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </View>
      ) : !list.length ? (
        <View className="items-center gap-2 px-6 py-8">
          <Icon as={PiggyBank} size={36} className="text-muted-foreground/60" />
          <Text className="font-medium">No savings yet</Text>
          <Text className="text-center text-sm text-muted-foreground">
            Start one for an emergency fund, a trip, a bike or anything you&apos;re saving for. Set how much you want and by when, and we work out what to put in each month.
          </Text>
        </View>
      ) : (
        <>
          <View className="px-4 pt-4">
            <View className="items-center rounded-2xl bg-success/10 px-3 py-5">
              <Text className="text-sm font-medium text-muted-foreground">In savings</Text>
              <Text numberOfLines={1} adjustsFontSizeToFit className="mt-1 text-3xl font-bold tracking-tight text-success">
                {money(sum.total)}
              </Text>
              <Text numberOfLines={1} className="mt-1.5 text-xs text-muted-foreground">
                <Text className="text-xs font-semibold text-foreground">{money(sum.monthSaved)}</Text>
                {sum.monthGoal > 0 ? ` of ${money(sum.monthGoal)}` : ""} saved in {monthLabel(monthOf(today))}
              </Text>
              {sum.monthGoal > 0 && <Meter pct={Math.min(100, (sum.monthSaved / sum.monthGoal) * 100)} fillClassName="bg-success" className="mt-2 w-48" label="Saved this month" />}
            </View>
          </View>
          {sum.monthGoal > 0 && (
            <View className="mx-4 mt-3 flex-row items-center gap-3 rounded-xl border border-border px-3 py-2.5">
              <View className="min-w-0 flex-1">
                <Text className="text-sm font-medium">Keep it out of daily spending</Text>
                <Text className="text-xs text-muted-foreground">
                  {sum.monthLeft > 0 ? `${money(sum.monthLeft)} still to save this month is held back from what you can spend each day.` : "This month's savings are done."}
                </Text>
              </View>
              <Switch
                checked={settings.dashboard.holdSavings}
                disabled={saveSettings.isPending}
                onCheckedChange={(v) => saveSettings.mutate({ ...settings, dashboard: { ...settings.dashboard, holdSavings: v } })}
                accessibilityLabel="Keep this month's savings out of daily spending"
              />
            </View>
          )}
          <View className="gap-2.5 p-4">
            {list.map(({ s, p }) => (
              <Motion key={s.id}><SavingCard s={s} p={p} onOpen={() => setOpenId(s.id)} /></Motion>
            ))}
          </View>
        </>
      )}

      <SavingDialog open={editing.open} saving={editing.saving} onClose={() => setEditing((e) => ({ ...e, open: false }))} />
      <SavingSheet saving={open} cash={rows} onClose={() => setOpenId(null)} onEdit={(s) => {
          // The edit form is its own sheet: close this one first (iOS can't show both side by side).
          setOpenId(null);
          setTimeout(() => setEditing({ open: true, saving: s }), 350);
        }}
      />
    </Card>
  );
}

function SavingCard({ s, p, onOpen }: { s: Saving; p: SavingProgress; onOpen: () => void }) {
  const { money } = useFormat();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${s.name}, ${money(p.saved)}`} onPress={onOpen} className="flex-row items-center gap-3 rounded-2xl border border-border bg-card p-3 active:bg-accent">
      <CategoryIcon icon={s.icon} color={s.color} size="md" className="h-11 w-11" />
      <View className="min-w-0 flex-1">
        <View className="flex-row items-baseline justify-between gap-2">
          <Text numberOfLines={1} className="shrink font-semibold">
            {s.name}
          </Text>
          <Text className="text-sm font-bold">{money(p.saved)}</Text>
        </View>
        {p.target !== null && (
          <View className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
            <View className="h-full rounded-full" style={{ width: `${p.share * 100}%`, backgroundColor: s.color }} />
          </View>
        )}
        <Text numberOfLines={1} className={cn("mt-1 text-xs text-muted-foreground", p.reached && "font-medium text-success", p.late && "text-warning")}>
          {p.target !== null && !p.reached ? `${Math.round(p.share * 100)}% of ${money(p.target)} · ` : ""}
          {progressLine(p, money)}
        </Text>
      </View>
      <Icon as={ChevronRight} size={18} className="text-muted-foreground" />
    </Pressable>
  );
}

/* One Savings: numbers, put in / take out, history ----------------------- */

function SavingSheet({ saving, cash, onClose, onEdit }: { saving: Saving | null; cash: CashEntry[]; onClose: () => void; onEdit: (s: Saving) => void }) {
  const { money, date } = useFormat();
  const today = todayKey();
  const [moving, setMoving] = React.useState<SavingDirection | null>(null);
  const [menu, setMenu] = React.useState(false);
  const del = useDeleteSaving();
  const delRow = useDeleteCash();
  // Keep showing the last one while the sheet slides away.
  const [last, setLast] = React.useState(saving);
  if (saving && saving !== last) setLast(saving);
  const s = saving ?? last;
  if (!s) return null;
  const p = savingProgress(s, cash, today);
  const history = savingRows(cash, s.id);

  const remove = async () => {
    const ok = await confirm({
      title: `Delete ${s.name}?`,
      message: p.saved > 0 ? `${money(p.saved)} in it goes back to the accounts it came from, and its history is removed.` : "It and its history are removed.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    await del.mutateAsync(s.id);
    toast.success("Deleted");
    onClose();
  };

  const removeRow = async (r: CashEntry) => {
    const ok = await confirm({
      title: "Delete this entry?",
      message: r.amount < 0 ? `${money(-r.amount)} goes back to ${sourceLabel(r)}.` : `${money(r.amount)} goes back into ${s.name}.`,
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    await delRow.mutateAsync(r.id);
    toast.success("Entry deleted");
  };

  return (
    <>
      <Dialog
        open={!!saving}
        onOpenChange={(o) => !o && onClose()}
        size="lg"
        title={s.name}
        description={s.note || (s.target ? `Saving for ${money(s.target)}${s.targetDate ? ` by ${date(s.targetDate)}` : ""}` : "Money set aside")}
        footer={
          <>
            <Button variant="outline" onPress={() => setMenu(true)}>
              More
            </Button>
            <Button variant="outline" onPress={onClose}>
              Close
            </Button>
          </>
        }
      >
        <View className="rounded-2xl bg-success/10 p-4">
          <View className="flex-row items-center gap-3">
            <CategoryIcon icon={s.icon} color={s.color} size="lg" />
            <View className="min-w-0 flex-1">
              <Text className="text-xs text-muted-foreground">In it now</Text>
              <Text numberOfLines={1} adjustsFontSizeToFit className="text-3xl font-bold text-success">
                {money(p.saved)}
              </Text>
            </View>
          </View>
          {p.target !== null && (
            <>
              <View className="mt-3 h-2 overflow-hidden rounded-full bg-background/80">
                <View className="h-full rounded-full" style={{ width: `${p.share * 100}%`, backgroundColor: s.color }} />
              </View>
              <Text className="mt-1.5 text-xs text-muted-foreground">
                {Math.round(p.share * 100)}% of {money(p.target)}
                {p.reached ? " · target reached" : ` · ${money(p.toGo)} to go`}
              </Text>
            </>
          )}
        </View>
        <View className="flex-row gap-2">
          <Stat label="This month" value={money(p.savedThisMonth)} />
          <Stat label="Monthly" value={p.perMonth > 0 ? money(p.perMonth) : "—"} />
          <Stat label={p.monthsLeft !== null ? "Months left" : "Target date"} value={p.monthsLeft !== null ? String(p.monthsLeft) : "—"} />
        </View>
        {!p.reached && p.perMonth > 0 && (
          <Text className="rounded-xl bg-muted/60 px-3 py-2.5 text-sm">
            {p.monthLeft > 0 ? `Put in ${money(p.monthLeft)} more this month${s.monthly ? "" : " to reach it on time"}.` : "You've put in this month's amount. Well done!"}
          </Text>
        )}
        <View className="flex-row gap-2">
          <Button icon={ArrowDownLeft} className="flex-1" onPress={() => setMoving("IN")}>
            Add money
          </Button>
          <Button icon={ArrowUpRight} variant="outline" className="flex-1" disabled={p.saved <= 0} onPress={() => setMoving("OUT")}>
            Take out
          </Button>
        </View>

        <Text className="mt-1 text-sm font-semibold">History</Text>
        {!history.length ? (
          <Text className="rounded-xl border border-dashed border-border px-3 py-4 text-center text-sm text-muted-foreground">Nothing put in yet.</Text>
        ) : (
          <View className="overflow-hidden rounded-xl border border-border">
            {history.map((r, i) => {
              const into = r.amount < 0;
              return (
                <Motion key={r.id}><View className={cn("flex-row items-center gap-3 px-3 py-2.5", i > 0 && "border-t border-border")}>
                  <View className={cn("h-8 w-8 items-center justify-center rounded-lg", into ? "bg-success/10" : "bg-muted")}>
                    <Icon as={into ? ArrowDownLeft : ArrowUpRight} size={16} className={into ? "text-success" : "text-muted-foreground"} />
                  </View>
                  <View className="min-w-0 flex-1">
                    <Text numberOfLines={1} className="text-sm font-medium">
                      {r.note || (into ? "Put in" : "Taken out")}
                    </Text>
                    <Text numberOfLines={1} className="text-xs text-muted-foreground">
                      {date(r.startDate)} · {into ? "from" : "to"} {sourceLabel(r)}
                    </Text>
                  </View>
                  <Text className={cn("text-sm font-semibold", into ? "text-success" : "text-muted-foreground")}>
                    {into ? "+" : "−"}
                    {money(Math.abs(r.amount))}
                  </Text>
                  <Pressable accessibilityRole="button" accessibilityLabel="Delete this entry" hitSlop={8} onPress={() => void removeRow(r)} className="-mr-1 h-9 w-9 items-center justify-center rounded-lg active:bg-accent">
                    <Icon as={Trash2} size={16} className="text-muted-foreground" />
                  </Pressable>
                </View></Motion>
              );
            })}
          </View>
        )}

        {/* iOS shows a second sheet only when it's rendered inside the first one; side by side, it never opens. */}
        <ActionSheet
          open={menu}
          onOpenChange={setMenu}
          title={s.name}
          actions={[
            { label: "Edit", icon: Pencil, onPress: () => onEdit(s) },
            { label: "Delete", icon: Trash2, destructive: true, onPress: () => void remove() },
          ]}
        />
        <MoveDialog saving={s} saved={p.saved} direction={moving} onClose={() => setMoving(null)} />
      </Dialog>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View className="min-w-0 flex-1 items-center rounded-xl border border-border px-2 py-2">
      <Text className="text-[12px] text-muted-foreground">{label}</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit className="text-sm font-semibold">
        {value}
      </Text>
    </View>
  );
}

/* Add money / take out ---------------------------------------------------- */

function MoveDialog({ saving, saved, direction, onClose }: { saving: Saving; saved: number; direction: SavingDirection | null; onClose: () => void }) {
  const [last, setLast] = React.useState(direction);
  if (direction && direction !== last) setLast(direction);
  const session = useOpenSession(!!direction);
  const shown = direction ?? last;
  if (!shown) return null;
  return <MoveDialogBody key={session} open={!!direction} saving={saving} saved={saved} direction={shown} onClose={onClose} />;
}

function MoveDialogBody({ open, saving, saved, direction, onClose }: { open: boolean; saving: Saving; saved: number; direction: SavingDirection; onClose: () => void }) {
  const move = useMoveSaving();
  const { money } = useFormat();
  const { options, fallback } = useMoneySources();
  const [amount, setAmount] = React.useState("");
  const [date, setDate] = React.useState(todayKey());
  const [note, setNote] = React.useState("");
  const [source, setSource] = React.useState<MoneySource>({ sourceType: fallback.sourceType, bankName: fallback.bankName });
  const [error, setError] = React.useState<string | null>(null);
  const into = direction === "IN";
  const n = Number(amount);
  const accounts = options.length ? options : [toOption(null)];

  const submit = async () => {
    if (!(n > 0)) return setError("Enter the amount.");
    if (!into && Math.round(n * 100) > Math.round(saved * 100)) return setError(`Only ${money(saved)} is in ${saving.name}.`);
    setError(null);
    try {
      await move.mutateAsync({ saving, input: { direction, amount: n, date, note, sourceType: source.sourceType, bankName: source.bankName } });
      // Passing 25 / 50 / 75 % of the target, or reaching it: celebrate it.
      const milestone = into ? savingMilestone(saved, saved + n, saving.target) : null;
      if (milestone && saving.target) {
        const t = savingMilestoneText(milestone, saving.name, saved + n, saving.target, money);
        toast.success(t.title, { description: t.body, duration: 5000 });
      } else toast.success(into ? `${money(n)} put into ${saving.name}` : `${money(n)} taken out of ${saving.name}`);
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      popup
      title={`${into ? "Add money" : "Take out"} · ${saving.name}`}
      description={into ? undefined : `${money(saved)} is in it now.`}
      footer={
        <>
          <Button variant="outline" onPress={onClose}>
            Cancel
          </Button>
          <Button loading={move.isPending} onPress={() => void submit()}>
            {into ? "Add money" : "Take out"}
          </Button>
        </>
      }
    >
      <Field label="Amount" required>
        <Input autoFocus className="h-14 text-2xl font-bold" keyboardType="decimal-pad" inputMode="decimal" placeholder="0" value={amount} onChangeText={(x) => setAmount(cleanAmount(x))} />
      </Field>
      <Field label={into ? "Take it from" : "Put it back into"}>
        <View accessibilityRole="radiogroup" className="flex-row flex-wrap gap-2">
          {accounts.map((o) => {
            const active = toOption(source).key === o.key;
            return (
              <Pressable
                key={o.key}
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
                onPress={() => setSource({ sourceType: o.sourceType, bankName: o.bankName })}
                className={cn("h-11 flex-row items-center gap-2 rounded-full border border-border px-4 active:bg-accent", active && "border-primary bg-primary/10")}
              >
                <SourceIcon source={o} className={active ? "text-primary" : "text-foreground"} />
                <Text className={cn("text-sm font-medium", active && "text-primary")}>{o.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </Field>
      <Field label="Date">
        <ExpenseDateInput value={date} onChange={setDate} />
      </Field>
      <Field label="Description" hint="Optional">
        <Textarea placeholder={into ? "e.g. From salary, monthly saving" : "e.g. Hospital bill, bought the bike"} maxLength={300} value={note} onChangeText={setNote} />
      </Field>
      {n > 0 && (
        <Text className="rounded-xl bg-muted/60 px-3 py-2.5 text-sm font-medium">
          {into ? `${money(n)} leaves ${sourceLabel(source)}. ${saving.name} will have ${money(saved + n)}.` : `${money(n)} goes back to ${sourceLabel(source)}. ${saving.name} will have ${money(Math.max(0, saved - n))}.`}
        </Text>
      )}
      <FormAlert message={error} />
    </Dialog>
  );
}

/* New / edit ---------------------------------------------------------------- */

export function SavingDialog({ open, saving, onClose }: { open: boolean; saving: Saving | null; onClose: () => void }) {
  const session = useOpenSession(open);
  return <SavingDialogBody key={session} open={open} saving={saving} onClose={onClose} />;
}

function SavingDialogBody({ open, saving, onClose }: { open: boolean; saving: Saving | null; onClose: () => void }) {
  const save = useSaveSaving();
  const { money } = useFormat();
  const [name, setName] = React.useState(saving?.name ?? "");
  const [look, setLook] = React.useState(SAVING_LOOKS.find((l) => l.icon === saving?.icon) ?? (saving ? { icon: saving.icon, color: saving.color, label: "" } : SAVING_LOOKS[0]));
  const [target, setTarget] = React.useState(saving?.target ? String(saving.target) : "");
  const [targetDate, setTargetDate] = React.useState<string | null>(saving?.targetDate ?? null);
  const [monthly, setMonthly] = React.useState(saving?.monthly ? String(saving.monthly) : "");
  const [note, setNote] = React.useState(saving?.note ?? "");
  const [error, setError] = React.useState<string | null>(null);
  const t = Number(target);
  const m = Number(monthly);
  const months = targetDate && t > 0 ? monthsUntil(todayKey(), targetDate) : 0;

  const submit = async () => {
    if (!name.trim()) return setError("Give it a name, e.g. Emergency fund.");
    if (targetDate && targetDate < todayKey()) return setError("Pick a target date in the future.");
    setError(null);
    try {
      await save.mutateAsync({ id: saving?.id, name, icon: look.icon, color: look.color, target: t > 0 ? t : null, targetDate, monthly: m > 0 ? m : null, note });
      toast.success(saving ? "Saved" : `${name.trim()} started`);
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={saving ? `Edit ${saving.name}` : "New savings"}
      footer={
        <>
          <Button variant="outline" onPress={onClose}>
            Cancel
          </Button>
          <Button loading={save.isPending} onPress={() => void submit()}>
            {saving ? "Save" : "Start saving"}
          </Button>
        </>
      }
    >
      <Field label="Name" required>
        <Input className="h-12 text-base" placeholder="e.g. Emergency fund, Goa trip" maxLength={60} value={name} onChangeText={setName} />
      </Field>
      <Field label="Icon">
        <View accessibilityRole="radiogroup" className="flex-row flex-wrap gap-2">
          {SAVING_LOOKS.map((l) => {
            const on = look.icon === l.icon;
            return (
              <Pressable key={l.icon} accessibilityRole="radio" accessibilityLabel={l.label} accessibilityState={{ checked: on }} onPress={() => setLook(l)} className={cn("rounded-xl border-2 border-transparent p-0.5", on && "border-primary")}>
                <CategoryIcon icon={l.icon} color={l.color} size="md" />
              </Pressable>
            );
          })}
        </View>
      </Field>
      <View className="flex-row gap-3">
        <Field label="Target amount" hint="Optional" className="flex-1">
          <Input className="h-12 text-base" keyboardType="decimal-pad" inputMode="decimal" placeholder="e.g. 50000" value={target} onChangeText={(x) => setTarget(cleanAmount(x))} />
        </Field>
        <Field label="By" hint="Optional" className="flex-1">
          <DateField value={targetDate} onChange={setTargetDate} min={todayKey()} clearable placeholder="Any time" title="Reach it by" />
        </Field>
      </View>
      <Field label="Put in every month" hint={months && !(m > 0) ? `About ${money(Math.ceil(t / months))} a month reaches it on time` : "Optional"}>
        <Input className="h-12 text-base" keyboardType="decimal-pad" inputMode="decimal" placeholder={months ? String(Math.ceil(t / months)) : "e.g. 2000"} value={monthly} onChangeText={(x) => setMonthly(cleanAmount(x))} />
      </Field>
      <Field label="Note" hint="Optional">
        <Textarea placeholder="e.g. 6 months of expenses" maxLength={300} value={note} onChangeText={setNote} />
      </Field>
      <FormAlert message={error} />
    </Dialog>
  );
}

/* The old "Savings" expense category ----------------------------------------- */

function OldCategoryBanner({ category, savings }: { category: Category; savings: Saving[] }) {
  const { money } = useFormat();
  const save = useSaveSaving();
  const move = useImportSavingsCategory();
  const count = category.expenseCount ?? 0;
  const target = savings.find((s) => s.name.trim().toLowerCase() === "savings") ?? null;

  const run = async () => {
    const ok = await confirm({
      title: `Move "${category.name}" into Savings?`,
      message: `${count ? `Its ${pluralize(count, "entry", "entries")} become money put into Savings, on the same dates and from the same accounts. ` : ""}Your balances stay the same; they just stop counting as spending. The "${category.name}" category and any budget on it are then deleted.`,
      confirmLabel: "Move to Savings",
    });
    if (!ok) return;
    try {
      const into = target ?? (await save.mutateAsync({ name: "Savings", icon: "piggy-bank", color: "#008a17", target: null, targetDate: null, monthly: null, note: null }));
      const r = await move.mutateAsync({ saving: into, categoryId: category.id });
      toast.success(r.moved ? `${pluralize(r.moved, "entry", "entries")} moved into Savings` : "The old Savings category was removed");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <View className="mx-4 mt-4 gap-3 rounded-2xl border border-primary/30 bg-primary/5 p-3">
      <View className="flex-row items-center gap-3">
        <CategoryIcon icon={category.icon} color={category.color} size="md" />
        <View className="min-w-0 flex-1">
          <Text className="text-sm font-semibold">You have a &ldquo;{category.name}&rdquo; expense category</Text>
          <Text className="text-xs text-muted-foreground">
            {count ? `${pluralize(count, "entry", "entries")} (${money(category.total ?? 0)}) count as spending today. ` : ""}Move {count ? "them" : "it"} here so savings stop counting as expenses.
          </Text>
        </View>
      </View>
      <Button size="sm" loading={save.isPending || move.isPending} onPress={() => void run()}>
        Move to Savings
      </Button>
    </View>
  );
}
