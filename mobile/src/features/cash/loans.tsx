import * as React from "react";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { ArrowDownLeft, ArrowUpRight, CheckCircle2, HandCoins, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react-native";
import { Badge, Button, Card, CardDescription, CardTitle, Dialog, Field, Icon, Input, Segmented, Skeleton, Text, Textarea, confirm, toast } from "~/components/ui";
import { DateField } from "~/components/shared/date-field";
import { useDeleteLoan, useLoans, useSaveLoan } from "~/hooks/use-data";
import { useFormat } from "~/hooks/use-settings";
import { useZodForm } from "~/hooks/use-form";
import { errorMessage } from "~/lib/api";
import { cn, pluralize } from "~/lib/utils";
import { todayKey } from "@/lib/dates";
import { sumMoney } from "@/lib/money";
import { loanInputSchema } from "@/lib/validation";
import type { LoanEntry, LoanType } from "@/lib/types";
import { ActionSheet, FormAlert, MoneyInput, RadioTiles, cleanAmount, useOpenSession } from "./kit";

/* Totals ---------------------------------------------------------------- */

export interface LoanTotals {
  owe: number;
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

const TYPE_TEXT: Record<LoanType, { title: string; person: string; chip: string; fg: string; icon: typeof ArrowDownLeft }> = {
  BORROWED: { title: "Borrowed", person: "Borrowed from", chip: "bg-rose-500/10", fg: "text-rose-600 dark:text-rose-400", icon: ArrowDownLeft },
  LENT: { title: "Lent", person: "Lent to", chip: "bg-sky-500/10", fg: "text-sky-600 dark:text-sky-400", icon: ArrowUpRight },
};

/* Dashboard cards --------------------------------------------------------- */

/** Two cards with the combined amounts still open (shown once anything was added). For the dashboard. */
export function LoanSummaryCards({ className }: { className?: string }) {
  const { data, isLoading } = useLoans();
  const { money } = useFormat();
  const t = React.useMemo(() => loanTotals(data ?? []), [data]);
  if (isLoading || !t.any) return null;
  const cards = [
    { type: "BORROWED" as const, label: "You owe (borrowed)", amount: t.owe, count: t.oweCount },
    { type: "LENT" as const, label: "Owed to you (lent)", amount: t.owed, count: t.owedCount },
  ];
  return (
    <View accessibilityLabel="Borrowing and lending" className={cn("flex-row gap-3", className)}>
      {cards.map((c) => {
        const T = TYPE_TEXT[c.type];
        return (
          <Pressable key={c.type} className="flex-1" onPress={() => router.push({ pathname: "/cash", params: { section: "loans" } })} accessibilityRole="link">
            <Card className="flex-1 min-w-0 p-3.5">
              <View className="flex-row items-start justify-between gap-2">
                <Text className="min-w-0 flex-1 text-xs font-medium leading-snug text-muted-foreground">{c.label}</Text>
                <View className={cn("h-8 w-8 items-center justify-center rounded-lg", T.chip)}>
                  <Icon as={T.icon} size={16} className={T.fg} />
                </View>
              </View>
              <Text numberOfLines={1} adjustsFontSizeToFit className="mt-1 text-lg font-semibold tracking-tight">
                {money(c.amount)}
              </Text>
              <Text numberOfLines={1} className="mt-0.5 text-[11px] text-muted-foreground">
                {c.count ? pluralize(c.count, "open entry", "open entries") : "All settled"}
              </Text>
            </Card>
          </Pressable>
        );
      })}
    </View>
  );
}

/* Account page section ------------------------------------------------------ */

export function LoansSection({ className }: { className?: string }) {
  const { data, isLoading, error } = useLoans();
  const { money, date } = useFormat();
  const del = useDeleteLoan();
  const save = useSaveLoan();
  const [tab, setTab] = React.useState<LoanType>("BORROWED");
  const [editing, setEditing] = React.useState<{ open: boolean; loan: LoanEntry | null; type: LoanType }>({ open: false, loan: null, type: "BORROWED" });
  const [menu, setMenu] = React.useState<LoanEntry | null>(null);

  const loans = React.useMemo(() => data ?? [], [data]);
  const t = loanTotals(loans);
  const list = loans.filter((l) => l.type === tab);
  const today = todayKey();

  const settle = async (l: LoanEntry) => {
    try {
      await save.mutateAsync({ id: l.id, type: l.type, person: l.person, amount: l.amount, repaid: l.amount, loanDate: l.loanDate, dueDate: l.dueDate, note: l.note });
      toast.success(l.type === "BORROWED" ? `Marked as paid back to ${l.person}` : `Marked as received from ${l.person}`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const remove = async (l: LoanEntry) => {
    const ok = await confirm({
      title: `Delete this entry with ${l.person}?`,
      message: `${money(l.amount)} ${l.type === "BORROWED" ? "borrowed from" : "lent to"} ${l.person} will be removed.`,
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    await del.mutateAsync(l.id);
    toast.success("Deleted");
  };

  return (
    <Card className={cn("overflow-hidden", className)}>
      <View className="gap-3 border-b border-border p-4">
        <View className="flex-row items-center gap-3">
          <View className="h-10 w-10 items-center justify-center rounded-xl bg-primary/10">
            <Icon as={HandCoins} size={20} className="text-primary" />
          </View>
          <View className="min-w-0 flex-1">
            <CardTitle>Borrowing &amp; lending</CardTitle>
            <CardDescription className="mt-0.5">Money you owe others and money others owe you. It doesn&apos;t change your balance.</CardDescription>
          </View>
        </View>
        <Button icon={Plus} onPress={() => setEditing({ open: true, loan: null, type: tab })}>
          Add entry
        </Button>
      </View>

      <View className="flex-row gap-3 px-4 pt-4">
        <View className="flex-1 rounded-xl bg-rose-500/10 px-3 py-2.5">
          <Text className="text-xs text-muted-foreground">You owe</Text>
          <Text numberOfLines={1} adjustsFontSizeToFit className="text-lg font-semibold text-rose-600 dark:text-rose-400">
            {money(t.owe)}
          </Text>
        </View>
        <View className="flex-1 rounded-xl bg-sky-500/10 px-3 py-2.5">
          <Text className="text-xs text-muted-foreground">Owed to you</Text>
          <Text numberOfLines={1} adjustsFontSizeToFit className="text-lg font-semibold text-sky-600 dark:text-sky-400">
            {money(t.owed)}
          </Text>
        </View>
      </View>

      <View className="px-4 pt-4">
        <Segmented
          size="sm"
          value={tab}
          onChange={setTab}
          options={[
            { value: "BORROWED", label: `Borrowed (${loans.filter((l) => l.type === "BORROWED").length})` },
            { value: "LENT", label: `Lent (${loans.filter((l) => l.type === "LENT").length})` },
          ]}
        />
      </View>

      {error ? (
        <Text className="px-4 py-6 text-sm text-destructive">{errorMessage(error)}</Text>
      ) : isLoading ? (
        <View className="gap-2 p-4">
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </View>
      ) : list.length === 0 ? (
        <View className="items-center gap-2 px-6 py-8">
          <Icon as={HandCoins} size={36} className="text-muted-foreground/60" />
          <Text className="font-medium">{tab === "BORROWED" ? "Nothing borrowed yet" : "Nothing lent yet"}</Text>
          <Text className="text-center text-sm text-muted-foreground">
            {tab === "BORROWED" ? "Add money you took from someone, and when you plan to pay it back." : "Add money you gave someone, and when they should pay it back."}
          </Text>
        </View>
      ) : (
        <View className="gap-2.5 p-4">
          {list.map((l) => {
            const T = TYPE_TEXT[l.type];
            const overdue = !l.settled && !!l.dueDate && l.dueDate < today;
            return (
              <Pressable
                key={l.id}
                onPress={() => setMenu(l)}
                className={cn("flex-row items-center gap-3 rounded-2xl border border-border bg-card p-3 active:opacity-80", l.settled && "opacity-75")}
              >
                <View className={cn("h-11 w-11 items-center justify-center rounded-xl", T.chip)}>
                  <Icon as={T.icon} size={20} className={T.fg} />
                </View>
                <View className="min-w-0 flex-1">
                  <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
                    <Text numberOfLines={1} className="shrink font-semibold">
                      {l.person}
                    </Text>
                    {l.settled ? <Badge variant="success">Settled</Badge> : overdue ? <Badge variant="destructive">Overdue</Badge> : null}
                  </View>
                  <Text numberOfLines={1} className="text-xs text-muted-foreground">
                    {date(l.loanDate)}
                    {l.dueDate ? ` · due ${date(l.dueDate)}` : ""}
                    {l.repaid > 0 && !l.settled ? ` · ${money(l.repaid)} of ${money(l.amount)} paid back` : ""}
                    {l.note ? ` · ${l.note}` : ""}
                  </Text>
                </View>
                <View className="items-end">
                  <Text className="text-sm font-semibold">{money(l.settled ? l.amount : l.outstanding)}</Text>
                  {!l.settled && l.repaid > 0 ? <Text className="text-[11px] text-muted-foreground">left</Text> : null}
                </View>
                <Icon as={MoreHorizontal} size={18} className="-mr-1 text-muted-foreground" accessibilityLabel={`Actions for ${l.person}`} />
              </Pressable>
            );
          })}
        </View>
      )}

      <ActionSheet
        open={!!menu}
        onOpenChange={(o) => !o && setMenu(null)}
        title={menu?.person}
        actions={
          menu
            ? [
                ...(!menu.settled ? [{ label: menu.type === "BORROWED" ? "Mark as paid back" : "Mark as received", icon: CheckCircle2, onPress: () => settle(menu) }] : []),
                { label: "Edit", icon: Pencil, onPress: () => setEditing({ open: true, loan: menu, type: menu.type }) },
                { label: "Delete", icon: Trash2, destructive: true, onPress: () => remove(menu) },
              ]
            : []
        }
      />
      <LoanDialog open={editing.open} loan={editing.loan} type={editing.type} onClose={() => setEditing((e) => ({ ...e, open: false }))} onSaved={(type) => setTab(type)} />
    </Card>
  );
}

/* Add / edit dialog ------------------------------------------------------- */

function LoanDialog(props: { open: boolean; loan: LoanEntry | null; type: LoanType; onClose: () => void; onSaved: (type: LoanType) => void }) {
  const session = useOpenSession(props.open);
  return <LoanDialogBody key={session} {...props} />;
}

function LoanDialogBody({ open, loan, type, onClose, onSaved }: { open: boolean; loan: LoanEntry | null; type: LoanType; onClose: () => void; onSaved: (type: LoanType) => void }) {
  const save = useSaveLoan();
  const { currency, money } = useFormat();
  const form = useZodForm(
    loanInputSchema,
    loan
      ? {
          type: loan.type,
          person: loan.person,
          amount: String(loan.amount) as unknown as number,
          repaid: String(loan.repaid) as unknown as number,
          loanDate: loan.loanDate,
          dueDate: loan.dueDate ?? "",
          note: loan.note ?? "",
        }
      : { type, person: "", amount: "" as unknown as number, repaid: "0" as unknown as number, loanDate: todayKey(), dueDate: "", note: "" },
  );
  const e = form.errors;
  const kind = form.values.type as LoanType;

  const onSubmit = form.handleSubmit(async (v) => {
    try {
      await save.mutateAsync({ ...v, id: loan?.id });
      toast.success(loan ? "Saved" : `${money(v.amount)} ${v.type === "BORROWED" ? "borrowed from" : "lent to"} ${v.person} added`);
      onSaved(v.type);
      onClose();
    } catch (err) {
      form.setError("root", errorMessage(err));
    }
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={loan ? "Edit entry" : "Add borrowing or lending"}
      description="Keep track of who owes whom. This doesn't change your balance."
      footer={
        <>
          <Button variant="outline" onPress={onClose}>
            Cancel
          </Button>
          <Button loading={form.submitting} onPress={onSubmit}>
            {loan ? "Save changes" : "Add"}
          </Button>
        </>
      }
    >
      <RadioTiles
        label="Type"
        value={kind}
        onChange={(t) => form.set("type", t)}
        options={[
          { value: "BORROWED", label: "I borrowed", icon: ArrowDownLeft },
          { value: "LENT", label: "I lent", icon: ArrowUpRight },
        ]}
      />
      <Field label={TYPE_TEXT[kind].person} error={e.person} required>
        <Input {...form.field("person")} placeholder="Name" maxLength={60} autoComplete="off" autoCapitalize="words" />
      </Field>
      <View className="flex-row gap-3">
        <Field label="Amount" error={e.amount} required className="flex-1">
          <MoneyInput currencySymbol={currency.symbol} value={String(form.values.amount ?? "")} onChangeText={(t) => form.set("amount", cleanAmount(t) as unknown as number)} invalid={!!e.amount} />
        </Field>
        <Field label="Paid back so far" error={e.repaid} className="flex-1">
          <MoneyInput currencySymbol={currency.symbol} value={String(form.values.repaid ?? "")} onChangeText={(t) => form.set("repaid", cleanAmount(t) as unknown as number)} invalid={!!e.repaid} />
        </Field>
      </View>
      <View className="flex-row gap-3">
        <Field label="Date" error={e.loanDate} required className="flex-1">
          <DateField value={form.values.loanDate} onChange={(d) => d && form.set("loanDate", d)} max={todayKey()} invalid={!!e.loanDate} />
        </Field>
        <Field label="Due date" error={e.dueDate} className="flex-1">
          <DateField value={(form.values.dueDate as string | null | undefined) || null} onChange={(d) => form.set("dueDate", d ?? "")} min={form.values.loanDate} clearable placeholder="Optional" invalid={!!e.dueDate} />
        </Field>
      </View>
      <Field label="Note" error={e.note}>
        <Textarea {...form.field("note")} value={(form.values.note as string | null | undefined) ?? ""} placeholder="Optional" maxLength={500} />
      </Field>
      <FormAlert message={e.root} />
    </Dialog>
  );
}
