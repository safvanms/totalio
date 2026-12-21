import * as React from "react";
import { ActivityIndicator, FlatList, Pressable, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, Check, ChevronDown, Crown, FileSpreadsheet, FlaskConical, KeyRound, Landmark, ShieldCheck, Upload, XCircle } from "lucide-react-native";
import { describeRange, retentionCutoffKey, todayKey } from "@/lib/dates";
import { sumMoney } from "@/lib/money";
import { BANK_SUGGESTIONS } from "@/lib/sources";
import { parseStatementTable, type StatementResult, type StatementRow } from "@/lib/statement-parse";
import type { Category } from "@/lib/types";
import { Button, Checkbox, Dialog, Field, Icon, Input, Text, toast, type ButtonProps } from "~/components/ui";
import { CategoryIcon } from "~/components/shared/common";
import { DateField } from "~/components/shared/date-field";
import { usePaidAccess, usePlan } from "~/hooks/use-billing";
import { useCash, useCategories, useCreateCategory, useCreateExpenses, useExpensePoints, useSaveCash } from "~/hooks/use-data";
import { useDateRange } from "~/hooks/use-date-range";
import { useFormat } from "~/hooks/use-settings";
import { useTerms } from "~/hooks/use-terms";
import { errorMessage } from "~/lib/api";
import { PAYMENTS } from "~/lib/config";
import { cn, pluralize } from "~/lib/utils";
import { useAuth } from "~/stores/auth-store";
import { useFlows } from "~/stores/flows-store";
import { ChoosePlanAndPay } from "~/features/billing/billing-ui";
import { PdfPasswordError, readStatementAsset, STATEMENT_TYPES } from "./statement-read";

/*
 * "Upload bank statement" (the website's components/data/statement-import.tsx):
 * read a statement, list every debit as an expense and every credit as money
 * added to that bank, let the person check and edit, then save. Only the last
 * 13 months are kept (the app's history window). Opened with useFlows().openStatement().
 */

/** Statement expenses go to this category unless the person picks another. Made on first save if it doesn't exist yet. */
const BANK_DEBITS = { name: "Bank Debits", description: "Expenses added from bank statements", color: "#257de0", icon: "landmark", type: "NORMAL" as const };
const NEW_BANK_DEBITS = "new:bank-debits";

const SAVE_CHUNK = 200; // the server takes up to 200 expenses per request
const PAGE = 40; // rows shown at a time, so long statements stay quick

interface ReviewRow extends StatementRow {
  include: boolean;
  /** "" = use the default category */
  categoryId: string;
  /** Same date and amount is already in the app */
  duplicate: boolean;
}

const endOfMonth = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  return `${y}-${String(m).padStart(2, "0")}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
};

type Stage = { kind: "pick"; error?: string } | { kind: "reading" } | { kind: "password"; wrong: boolean } | { kind: "review" };

/** "Upload statement" button (Settings → Data, Account…): opens the import, which checks the plan itself. */
export function StatementImportButton({ variant = "outline", size = "sm", className }: { variant?: ButtonProps["variant"]; size?: ButtonProps["size"]; className?: string }) {
  const open = useFlows((s) => s.openStatement);
  const access = usePaidAccess();
  return (
    <Button variant={variant} size={size} icon={Landmark} iconRight={access !== "ok" ? Crown : undefined} onPress={open} className={className}>
      Upload statement
    </Button>
  );
}

/** Global host: the dialog for the flow, or the plan / demo note in its place. */
export function StatementImportDialog() {
  const open = useFlows((s) => s.statement);
  const close = useFlows((s) => s.closeStatement);
  const access = usePaidAccess();
  const onOpenChange = (o: boolean) => !o && close();
  if (access === "demo") return <DemoOnlyNote open={open} onOpenChange={onOpenChange} feature="Bank statement upload" />;
  if (access === "upgrade") return <UpgradeNote open={open} onOpenChange={onOpenChange} />;
  return <ImportFlow open={open} onOpenChange={onOpenChange} />;
}

function UpgradeNote({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const plan = usePlan();
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={
        <View className="flex-row items-center gap-2">
          <Icon as={Crown} size={20} className="text-amber-500" />
          <Text className="flex-1 text-lg font-semibold tracking-tight">{PAYMENTS ? "Upgrade to upload statements" : "Bank statement upload"}</Text>
        </View>
      }
      description={
        PAYMENTS
          ? "Bank statement upload is part of the General and Business plans. You're on the Free plan. Upgrade to add months of expenses and money in from your statement in one go."
          : "Bank statement upload is part of the General and Business plans. You're on the Free plan."
      }
    >
      <View className="gap-2">
        {["Upload a PDF, Excel or CSV statement from your bank", "Debits become expenses, credits become money in", "Read securely and never stored", "Check and edit every row before saving"].map((f) => (
          <View key={f} className="flex-row items-start gap-2">
            <Icon as={Check} size={16} className="mt-0.5 text-success" />
            <Text className="flex-1 text-sm">{f}</Text>
          </View>
        ))}
      </View>
      {plan?.canPay ? <ChoosePlanAndPay plan={plan} /> : null}
    </Dialog>
  );
}

/** Shown in the demo instead of a paid feature. */
function DemoOnlyNote({ open, onOpenChange, feature }: { open: boolean; onOpenChange: (o: boolean) => void; feature: string }) {
  const exitDemo = useAuth((s) => s.exitDemo);
  const [leaving, setLeaving] = React.useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title={
        <View className="flex-row items-center gap-2">
          <Icon as={Crown} size={20} className="text-amber-500" />
          <Text className="text-lg font-semibold tracking-tight">Not available in the demo</Text>
        </View>
      }
      description={`${feature} is part of the General and Business plans, so it's turned off in the demo. Exit the demo to use it in your own account.`}
      footer={
        <>
          <Button variant="outline" onPress={() => onOpenChange(false)}>
            Keep exploring
          </Button>
          <Button
            loading={leaving}
            icon={leaving ? undefined : FlaskConical}
            onPress={async () => {
              setLeaving(true);
              try {
                onOpenChange(false);
                await exitDemo();
              } catch (err) {
                toast.error(errorMessage(err));
              } finally {
                setLeaving(false);
              }
            }}
          >
            Exit demo
          </Button>
        </>
      }
    />
  );
}

function ImportFlow({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useTerms();
  const { money, dateFormat } = useFormat();
  const { data: categories = [] } = useCategories();
  const normal = React.useMemo(() => categories.filter((c) => c.type === "NORMAL"), [categories]);
  const bankDebits = normal.find((c) => c.name.trim().toLowerCase() === BANK_DEBITS.name.toLowerCase());
  // Until it exists, "Bank Debits" is offered first in the list and made when saving.
  const choices = React.useMemo(() => (bankDebits ? normal : [{ ...BANK_DEBITS, id: NEW_BANK_DEBITS, code: "new" } as unknown as Category, ...normal]), [bankDebits, normal]);
  const createCategory = useCreateCategory();
  const cutoff = retentionCutoffKey();
  const today = todayKey();
  const { data: points = [] } = useExpensePoints({ from: cutoff, to: today }, { enabled: open });
  const { data: cash = [] } = useCash();
  const createExpenses = useCreateExpenses();
  const saveCash = useSaveCash();
  const dashboardRange = useDateRange("dashboard");
  const expensesRange = useDateRange("expenses");

  const [stage, setStage] = React.useState<Stage>({ kind: "pick" });
  const [asset, setAsset] = React.useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [password, setPassword] = React.useState("");
  const [result, setResult] = React.useState<StatementResult | null>(null);
  const [rows, setRows] = React.useState<ReviewRow[]>([]);
  const [bank, setBank] = React.useState("");
  const [defaultCat, setDefaultCat] = React.useState("");
  const [tab, setTab] = React.useState<"debit" | "credit">("debit");
  const [saving, setSaving] = React.useState<{ done: number; total: number } | null>(null);
  const [visible, setVisible] = React.useState(PAGE);
  /** Row whose category is being picked ("default" = the default category) */
  const [picking, setPicking] = React.useState<string | null>(null);

  const reset = () => {
    setStage({ kind: "pick" });
    setAsset(null);
    setPassword("");
    setResult(null);
    setRows([]);
    setBank("");
    setTab("debit");
    setSaving(null);
    setVisible(PAGE);
  };

  const read = async (a: DocumentPicker.DocumentPickerAsset | null, pw?: string) => {
    if (!a) return;
    setAsset(a);
    setStage({ kind: "reading" });
    try {
      const { table, context } = await readStatementAsset(a, pw);
      const r = parseStatementTable(table, { today, cutoff, context: `${a.name} ${context}` });
      const have = new Set(points.map((p) => `${p.expenseDate}|${p.amount}`));
      const haveIn = new Set(cash.map((c) => `${c.startDate}|${c.amount}`));
      setDefaultCat(bankDebits?.id ?? NEW_BANK_DEBITS);
      const opening: StatementRow[] = r.opening
        ? [{ id: "opening", date: r.opening.date, particular: "Opening balance", narration: "Balance in the account before the first row of this statement", amount: r.opening.amount, type: "credit", kind: "", unsure: false }]
        : [];
      setRows(
        [...opening, ...r.rows].map((x) => {
          const duplicate = x.type === "debit" ? have.has(`${x.date}|${x.amount}`) : haveIn.has(`${x.date}|${x.amount}`);
          return { ...x, include: !duplicate, duplicate, categoryId: "" };
        }),
      );
      setResult(r);
      setBank(r.bank ?? "");
      setTab(r.rows.some((x) => x.type === "debit") ? "debit" : "credit");
      setStage({ kind: "review" });
    } catch (e) {
      if (e instanceof PdfPasswordError) return setStage({ kind: "password", wrong: e.wrong });
      setStage({ kind: "pick", error: errorMessage(e) });
    }
  };

  const pick = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: STATEMENT_TYPES, copyToCacheDirectory: true, multiple: false });
    if (r.canceled || !r.assets[0]) return;
    setPassword("");
    await read(r.assets[0]);
  };

  const update = React.useCallback((id: string, patch: Partial<ReviewRow>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r))), []);

  const debits = rows.filter((r) => r.type === "debit");
  const credits = rows.filter((r) => r.type === "credit");
  const chosenDebits = debits.filter((r) => r.include);
  const chosenCredits = credits.filter((r) => r.include);
  const shown = tab === "debit" ? debits : credits;
  const allOn = shown.length > 0 && shown.every((r) => r.include);
  const someOn = shown.some((r) => r.include);

  const problems = (() => {
    const list: string[] = [];
    if (chosenDebits.length && !defaultCat && chosenDebits.some((r) => !r.categoryId)) list.push(`Choose a default ${t.category} for the expenses.`);
    const bad = [...chosenDebits, ...chosenCredits].filter((r) => !r.particular.trim() || !(r.amount > 0) || !r.date || r.date < cutoff || r.date > today);
    if (bad.length) list.push(`${pluralize(bad.length, "row")} need a name, an amount above 0 and a date within the last 13 months.`);
    return list;
  })();

  const save = async () => {
    if (problems.length) return void toast.error(problems[0]);
    const source = { sourceType: "BANK" as const, bankName: bank.trim() || null };
    const expenses = chosenDebits.map((r) => ({
      categoryId: r.categoryId || defaultCat,
      particular: r.particular.trim().slice(0, 120),
      amount: r.amount,
      expenseDate: r.date,
      description: r.narration !== r.particular ? r.narration.slice(0, 500) : null,
      notes: null,
      ...source,
    }));
    const total = expenses.length + chosenCredits.length;
    let done = 0;
    setSaving({ done, total });
    try {
      if (expenses.some((x) => x.categoryId === NEW_BANK_DEBITS)) {
        const made = await createCategory.mutateAsync(BANK_DEBITS);
        expenses.forEach((x) => {
          if (x.categoryId === NEW_BANK_DEBITS) x.categoryId = made.id;
        });
        setDefaultCat((d) => (d === NEW_BANK_DEBITS ? made.id : d));
        setRows((rs) => rs.map((r) => (r.categoryId === NEW_BANK_DEBITS ? { ...r, categoryId: made.id } : r)));
      }
      for (let i = 0; i < expenses.length; i += SAVE_CHUNK) {
        const chunk = expenses.slice(i, i + SAVE_CHUNK);
        await createExpenses.mutateAsync(chunk);
        done += chunk.length;
        setSaving({ done, total });
      }
      for (const r of chosenCredits) {
        // Money in stays in the bank: it counts from its date to the end of this month, so it shows in today's balance.
        await saveCash.mutateAsync({ title: r.particular.trim().slice(0, 60), amount: r.amount, startDate: r.date, endDate: endOfMonth(today), note: r.narration.slice(0, 500), ...source });
        done += 1;
        setSaving({ done, total });
      }
      // Statement rows are often from earlier months: widen Dashboard and Expenses (only if needed) so they show there.
      const earliest = [...chosenDebits, ...chosenCredits].reduce((m, r) => (r.date < m ? r.date : m), today);
      let widened = false;
      for (const s of [dashboardRange, expensesRange]) {
        if (s.range.from && earliest < s.range.from) {
          s.setState({ preset: "custom", from: earliest, to: today });
          widened = true;
        }
      }
      toast.success(
        [chosenDebits.length && pluralize(chosenDebits.length, "expense"), chosenCredits.length && `${pluralize(chosenCredits.length, "entry", "entries")} as money in`].filter(Boolean).join(" and ") +
          " added from your statement",
        widened ? { description: `Dashboard and Expenses now show ${describeRange({ from: earliest, to: today }, dateFormat)}, so you can see them. Change the dates there any time.` } : undefined,
      );
      onOpenChange(false);
      reset();
    } catch (e) {
      // What was saved stays saved: drop it from the list so a retry doesn't add it twice.
      const savedDebits = new Set(chosenDebits.slice(0, Math.min(done, chosenDebits.length)).map((r) => r.id));
      const savedCredits = new Set(chosenCredits.slice(0, Math.max(0, done - chosenDebits.length)).map((r) => r.id));
      setRows((rs) => rs.filter((r) => !savedDebits.has(r.id) && !savedCredits.has(r.id)));
      toast.error(`${done ? `${done} saved, then: ` : ""}${errorMessage(e)}`);
      setSaving(null);
    }
  };

  const busy = !!saving;
  const catById = React.useMemo(() => new Map(choices.map((c) => [c.id, c])), [choices]);
  const saveLabel = saving
    ? `Saving ${saving.done}/${saving.total}…`
    : `Add ${[chosenDebits.length && pluralize(chosenDebits.length, "expense"), chosenCredits.length && pluralize(chosenCredits.length, "credit")].filter(Boolean).join(" & ") || "entries"}`;

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(o) => {
          if (busy) return;
          onOpenChange(o);
          if (!o) reset();
        }}
        dismissable={!busy}
        size={stage.kind === "review" ? "full" : "lg"}
        title={
          <View className="flex-row items-center gap-2">
            <Icon as={Landmark} size={20} className="text-primary" />
            <Text className="text-lg font-semibold tracking-tight">Upload bank statement</Text>
          </View>
        }
        description="Debits become expenses and credits become money added to the bank. You can check and edit every row before saving."
        footer={
          <>
            <Button variant="outline" onPress={() => onOpenChange(false)} disabled={busy}>
              Cancel
            </Button>
            {stage.kind === "review" && (
              <Button onPress={save} loading={busy} disabled={!chosenDebits.length && !chosenCredits.length}>
                {saveLabel}
              </Button>
            )}
          </>
        }
      >
        {(stage.kind === "pick" || stage.kind === "reading") && (
          <>
            <Pressable
              disabled={stage.kind === "reading"}
              onPress={pick}
              className="items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border px-6 py-10 active:border-primary/60 active:bg-primary/5"
            >
              <View className="h-12 w-12 items-center justify-center rounded-2xl bg-primary/10">
                {stage.kind === "reading" ? <ActivityIndicator /> : <Icon as={Upload} size={20} className="text-primary" />}
              </View>
              <Text className="text-center text-sm font-medium">{stage.kind === "reading" ? `Reading ${asset?.name}…` : "Tap to choose your statement"}</Text>
              <Text className="text-center text-xs text-muted-foreground">PDF, Excel or CSV from your net banking or bank app</Text>
            </Pressable>
            {stage.kind === "pick" && stage.error && (
              <View accessibilityRole="alert" className="flex-row gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-3">
                <Icon as={XCircle} size={16} className="mt-0.5 text-destructive" />
                <View className="min-w-0 flex-1">
                  <Text className="text-sm font-medium text-destructive">Couldn&apos;t read {asset?.name ?? "the file"}</Text>
                  <Text className="mt-0.5 text-sm text-muted-foreground">{stage.error}</Text>
                </View>
              </View>
            )}
            <View className="gap-1.5">
              <View className="flex-row gap-2">
                <Icon as={ShieldCheck} size={14} className="text-success" />
                <Text className="flex-1 text-xs text-muted-foreground">
                  CSV files are read on this phone. PDF and Excel statements are read securely by Totalio&apos;s server and never stored.
                </Text>
              </View>
              <View className="flex-row gap-2">
                <Icon as={FileSpreadsheet} size={14} className="text-muted-foreground" />
                <Text className="flex-1 text-xs text-muted-foreground">Only the last 13 months are added. Older rows are left out.</Text>
              </View>
            </View>
          </>
        )}

        {stage.kind === "password" && (
          <View className="gap-3 rounded-xl border border-border p-4">
            <View className="flex-row items-center gap-2">
              <Icon as={KeyRound} size={16} className="text-primary" />
              <Text className="flex-1 text-sm font-medium">{asset?.name} is password-protected</Text>
            </View>
            <Text className="text-xs text-muted-foreground">
              Banks usually lock statements with a password such as part of your name and date of birth, or your customer ID. It&apos;s used only to open this file and
              isn&apos;t saved.
            </Text>
            <Field label="PDF password" error={stage.wrong ? "That password didn't open the PDF. Try again." : undefined}>
              <Input
                autoFocus
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="off"
                value={password}
                invalid={stage.wrong}
                onChangeText={setPassword}
                returnKeyType="go"
                onSubmitEditing={() => password && void read(asset, password)}
              />
            </Field>
            <View className="flex-row justify-end gap-2">
              <Button variant="ghost" onPress={reset}>
                Choose another file
              </Button>
              <Button disabled={!password} onPress={() => void read(asset, password)}>
                Open
              </Button>
            </View>
          </View>
        )}

        {stage.kind === "review" && result && (
          <>
            <View className="flex-row items-center justify-between gap-2 rounded-xl border border-border bg-muted/30 px-3 py-2.5">
              <Text numberOfLines={1} className="min-w-0 flex-1 text-sm font-medium">
                {asset?.name}
              </Text>
              <Button variant="ghost" size="xs" onPress={reset} disabled={busy}>
                Change file
              </Button>
            </View>

            <BankNameField value={bank} onChange={setBank} known={cash.map((c) => c.bankName).filter((b): b is string => !!b)} />
            <Field label={`${t.Category} for expenses`} hint={`Every expense goes here unless you pick another ${t.category} on its row.`}>
              <CategoryButton category={catById.get(defaultCat)} invalid={!defaultCat && chosenDebits.length > 0} onPress={() => setPicking("default")} />
            </Field>

            <View accessibilityRole="alert" className="flex-row gap-3 rounded-xl border border-warning/40 bg-warning/10 p-3">
              <Icon as={AlertTriangle} size={16} className="mt-0.5 text-warning" />
              <View className="min-w-0 flex-1">
                <Text className="text-sm font-medium">These entries were read automatically and can have mistakes</Text>
                <Text className="mt-0.5 text-sm text-muted-foreground">Before saving, check that every date, name, amount and {t.category} is correct.</Text>
              </View>
            </View>

            <Notes result={result} />

            <View className="rounded-xl border border-border">
              <View className="flex-row items-center gap-2 border-b border-border p-2">
                <View className="flex-1 flex-row gap-1 rounded-lg bg-muted/60 p-1" accessibilityRole="tablist">
                  {(
                    [
                      ["debit", "Expenses", ArrowUpRight, debits, chosenDebits],
                      ["credit", "Money in", ArrowDownLeft, credits, chosenCredits],
                    ] as const
                  ).map(([key, label, I, all, chosen]) => (
                    <Pressable
                      key={key}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: tab === key }}
                      onPress={() => {
                        setTab(key);
                        setVisible(PAGE);
                      }}
                      className={cn("min-w-0 flex-1 flex-row items-center justify-center gap-1.5 rounded-md px-2 py-1.5", tab === key ? "bg-card shadow-sm" : "shadow-none")}
                    >
                      <Icon as={I} size={14} className={key === "debit" ? "text-destructive" : "text-success"} />
                      <Text numberOfLines={1} className={cn("text-xs font-medium", tab === key ? "text-foreground" : "text-muted-foreground")}>
                        {label} · {chosen.length}/{all.length}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <Checkbox
                  checked={allOn ? true : someOn ? "indeterminate" : false}
                  onCheckedChange={(v) => setRows((rs) => rs.map((r) => (r.type === tab ? { ...r, include: v } : r)))}
                  label={<Text className="text-xs text-muted-foreground">All</Text>}
                />
              </View>

              {shown.length === 0 ? (
                <Text className="px-4 py-10 text-center text-sm text-muted-foreground">{tab === "debit" ? "No debits in the last 13 months." : "No credits in the last 13 months."}</Text>
              ) : (
                <>
                  {shown.slice(0, visible).map((r, i) => (
                    <Row
                      key={r.id}
                      row={r}
                      first={i === 0}
                      category={catById.get(r.categoryId || defaultCat)}
                      cutoff={cutoff}
                      today={today}
                      onChange={update}
                      onPickCategory={setPicking}
                    />
                  ))}
                  {shown.length > visible && (
                    <View className="items-center border-t border-border p-2">
                      <Button variant="ghost" size="sm" onPress={() => setVisible((v) => v + PAGE * 2)}>
                        {`Show more (${shown.length - visible} left)`}
                      </Button>
                    </View>
                  )}
                </>
              )}
              <View className="flex-row flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/30 px-3 py-2">
                <Text className="text-sm text-muted-foreground">
                  Expenses <Text className="text-sm font-semibold text-foreground">{money(sumMoney(chosenDebits.map((r) => r.amount)))}</Text>
                </Text>
                <Text className="text-sm text-muted-foreground">
                  Money in <Text className="text-sm font-semibold text-foreground">{money(sumMoney(chosenCredits.map((r) => r.amount)))}</Text>
                </Text>
              </View>
            </View>
          </>
        )}
      </Dialog>

      <CategoryPicker
        open={!!picking}
        onOpenChange={(o) => !o && setPicking(null)}
        title={picking === "default" ? `${t.Category} for expenses` : t.Category}
        categories={choices}
        value={picking === "default" ? defaultCat : (rows.find((r) => r.id === picking)?.categoryId || defaultCat)}
        onChange={(id) => {
          if (picking === "default") setDefaultCat(id);
          else if (picking) update(picking, { categoryId: id });
          setPicking(null);
        }}
      />
    </>
  );
}

function BankNameField({ value, onChange, known }: { value: string; onChange: (v: string) => void; known: string[] }) {
  const suggestions = [...new Set([...known, ...BANK_SUGGESTIONS])].slice(0, 8);
  return (
    <View className="gap-2">
      <Text className="text-xs font-medium text-muted-foreground">Bank account: expenses are paid from it, credits go into it</Text>
      <Input placeholder="e.g. SBI, HDFC" maxLength={40} autoComplete="off" autoCorrect={false} value={value} onChangeText={onChange} />
      <View className="flex-row flex-wrap gap-1.5" accessibilityLabel="Bank suggestions">
        {suggestions.map((b) => {
          const on = value.trim().toLowerCase() === b.toLowerCase();
          return (
            <Pressable key={b} onPress={() => onChange(b)} className={cn("rounded-full border border-border px-2.5 py-1 active:bg-accent", on && "border-primary bg-primary/10")}>
              <Text className={cn("text-xs", on ? "text-primary" : "text-muted-foreground")}>{b}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function CategoryButton({ category, invalid, onPress }: { category?: Category; invalid?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="combobox"
      onPress={onPress}
      className={cn("h-11 flex-row items-center gap-2 rounded-lg border border-input bg-card px-3", invalid && "border-destructive")}
    >
      {category ? <CategoryIcon icon={category.icon} color={category.color} size="xs" /> : null}
      <Text numberOfLines={1} className={cn("flex-1 text-base", !category && "text-muted-foreground/70")}>
        {category?.name ?? "Choose…"}
      </Text>
      <Icon as={ChevronDown} size={16} className="text-muted-foreground" />
    </Pressable>
  );
}

/** One picker for every row (a picker per row would mount dozens of sheets). */
function CategoryPicker({
  open,
  onOpenChange,
  title,
  categories,
  value,
  onChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  categories: Category[];
  value: string;
  onChange: (id: string) => void;
}) {
  const [q, setQ] = React.useState("");
  const list = q ? categories.filter((c) => `${c.code} ${c.name}`.toLowerCase().includes(q.toLowerCase())) : categories;
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) setQ("");
      }}
      title={title}
      size="full"
      scroll={false}
    >
      {categories.length > 8 && <Input value={q} onChangeText={setQ} placeholder="Search" autoCorrect={false} className="mb-2" />}
      <FlatList
        data={list}
        keyExtractor={(c) => c.id}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item: c }) => {
          const on = c.id === value;
          return (
            <Pressable onPress={() => onChange(c.id)} className={cn("min-h-[52px] flex-row items-center gap-3 rounded-lg px-2 active:bg-accent", on && "bg-accent")}>
              <CategoryIcon icon={c.icon} color={c.color} size="sm" />
              <Text numberOfLines={1} className={cn("flex-1 text-[15px]", on && "font-medium text-primary")}>
                {c.name}
              </Text>
              {on && <Icon as={Check} size={18} className="text-primary" />}
            </Pressable>
          );
        }}
      />
    </Dialog>
  );
}

function Notes({ result }: { result: StatementResult }) {
  const notes: string[] = [];
  if (result.older) notes.push(`${pluralize(result.older, "row")} older than 13 months left out.`);
  if (result.future) notes.push(`${pluralize(result.future, "row")} dated after today left out.`);
  if (result.corrected)
    notes.push(`${pluralize(result.corrected, "amount")} had the ₹ sign read as an extra digit (e.g. ₹1,500 as 21,500) and ${result.corrected === 1 ? "was" : "were"} corrected using the balance column: marked "Check".`);
  if (result.unsure) notes.push(`${pluralize(result.unsure, "row")} didn't match the balance on the statement and may be misread: they're marked "Check".`);
  if (!result.checked) notes.push("The statement has no balance column, so amounts couldn't be double-checked. Please look them over.");
  const info = ["Money in is added to the bank account in Account, and counts in its balance from its date until the end of this month.", "Rows with the same date and amount as an entry you already have are unticked."];
  return (
    <View className="gap-1">
      {[...notes, ...info].map((n) => (
        <View key={n} className="flex-row gap-2">
          <Icon as={AlertTriangle} size={14} className={cn("mt-px", info.includes(n) ? "text-muted-foreground" : "text-warning")} />
          <Text className="flex-1 text-xs text-muted-foreground">{n}</Text>
        </View>
      ))}
    </View>
  );
}

const Row = React.memo(function Row({
  row: r,
  first,
  category,
  cutoff,
  today,
  onChange,
  onPickCategory,
}: {
  row: ReviewRow;
  first: boolean;
  category?: Category;
  cutoff: string;
  today: string;
  onChange: (id: string, patch: Partial<ReviewRow>) => void;
  onPickCategory: (id: string) => void;
}) {
  const debit = r.type === "debit";
  const [amountText, setAmountText] = React.useState(Number.isFinite(r.amount) ? String(r.amount) : "");
  return (
    <View className={cn("gap-2 px-3 py-3", !first && "border-t border-border", !r.include && "opacity-50")}>
      <View className="flex-row items-start gap-3">
        <View className="h-11 justify-center">
          <Checkbox checked={r.include} onCheckedChange={(v) => onChange(r.id, { include: v })} />
        </View>
        <View className="min-w-0 flex-1">
          <Input accessibilityLabel="Particular" value={r.particular} maxLength={debit ? 120 : 60} onChangeText={(v) => onChange(r.id, { particular: v })} />
          <View className="mt-1 flex-row items-center gap-1.5">
            <Text numberOfLines={1} className="min-w-0 flex-1 text-[11px] text-muted-foreground">
              {r.narration}
            </Text>
            {r.unsure && (
              <View className="rounded-full bg-warning/15 px-2 py-0.5">
                <Text className="text-[11px] font-medium text-warning">Check</Text>
              </View>
            )}
            {r.duplicate && (
              <View className="rounded-full bg-muted px-2 py-0.5">
                <Text className="text-[11px] font-medium text-muted-foreground">Already added?</Text>
              </View>
            )}
          </View>
        </View>
        <View className="w-[7.5rem] justify-center">
          <Text className={cn("absolute left-3 z-10 text-sm font-semibold", debit ? "text-destructive" : "text-success")}>{debit ? "−" : "+"}</Text>
          <Input
            accessibilityLabel="Amount"
            keyboardType="decimal-pad"
            value={amountText}
            onChangeText={(v) => {
              const clean = v.replace(/[^\d.]/g, "");
              setAmountText(clean);
              onChange(r.id, { amount: clean === "" ? NaN : Number(clean) });
            }}
            className="pl-7 text-right"
          />
        </View>
      </View>
      <View className="flex-row gap-2 pl-8">
        <View className="min-w-0 flex-1">
          <DateField value={r.date} min={cutoff} max={today} onChange={(d) => onChange(r.id, { date: d ?? "" })} />
        </View>
        {debit ? (
          <View className="min-w-0 flex-1">
            <CategoryButton category={category} onPress={() => onPickCategory(r.id)} />
          </View>
        ) : null}
      </View>
    </View>
  );
});
