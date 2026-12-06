"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ChoosePlanAndPay, usePaidAccess, usePlan } from "@/components/billing/billing";
import { exitDemo } from "@/components/layout/demo";
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, Check, Crown, FileSpreadsheet, FlaskConical, KeyRound, Landmark, Loader2, ShieldCheck, Upload, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/overlays";
import { Checkbox, Field, Input } from "@/components/ui/primitives";
import { CategorySelect } from "@/components/shared/pickers";
import { BankNameField } from "@/components/cash/source-fields";
import { useCash, useCategories, useCreateCategory, useCreateExpenses, useExpensePoints, useSaveCash } from "@/hooks/use-data";
import { useDateRange } from "@/hooks/use-date-range";
import { useFormat } from "@/hooks/use-settings";
import { useTerms } from "@/hooks/use-terms";
import { errorMessage } from "@/lib/api-client";
import { describeRange, retentionCutoffKey, todayKey } from "@/lib/dates";
import { sumMoney } from "@/lib/money";
import { parseStatementTable, type StatementResult, type StatementRow } from "@/lib/statement-parse";
import { PdfPasswordError, readStatementFile, STATEMENT_ACCEPT } from "@/lib/statement-read";
import { cn, pluralize } from "@/lib/utils";
import type { Category } from "@/lib/types";

/** Statement expenses go to this category unless the person picks another. Made on first save if it doesn't exist yet. */
const BANK_DEBITS = { name: "Bank Debits", description: "Expenses added from bank statements", color: "#257de0", icon: "landmark", type: "NORMAL" as const };
const NEW_BANK_DEBITS = "new:bank-debits";

/*
 * "Upload bank statement": read a statement on this device, list every debit as an
 * expense and every credit as money added to that bank, let the user check and edit,
 * then save. Only the last 13 months are kept (the app's history window).
 */

const MAX_FILE_BYTES = 25 * 1024 * 1024;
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

/**
 * Bank statements are a paid feature (General or Business): the Free plan is asked to upgrade first,
 * and the demo never opens it.
 */
export function StatementImportButton() {
  const plan = usePlan();
  const access = usePaidAccess();
  const [open, setOpen] = useState(false);
  const [upgrade, setUpgrade] = useState(false);
  const [demoNote, setDemoNote] = useState(false);
  const needsPlan = access === "upgrade";
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => (access === "demo" ? setDemoNote(true) : needsPlan ? setUpgrade(true) : setOpen(true))}>
        <Landmark /> Upload statement
        {access !== "ok" && <Crown className="text-amber-500" />}
      </Button>
      {access === "ok" && <StatementImportDialog open={open} onOpenChange={setOpen} />}
      <DemoOnlyNote open={demoNote} onOpenChange={setDemoNote} feature="Bank statement upload" />
      {plan && (
        <Dialog open={upgrade} onOpenChange={setUpgrade}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Crown className="h-5 w-5 text-amber-500" /> Upgrade to upload statements
              </DialogTitle>
              <DialogDescription>
                Bank statement upload is part of the General and Business plans. You&apos;re on the Free plan. Upgrade to add months of expenses and money in from your statement in one go.
              </DialogDescription>
            </DialogHeader>
            <DialogBody className="space-y-4">
              <ul className="space-y-2 text-sm">
                {[
                  "Upload a PDF, Excel or CSV statement from your bank",
                  "Debits become expenses, credits become money in",
                  "Read on your device: the statement is never uploaded",
                  "Check and edit every row before saving",
                ].map((f) => (
                  <li key={f} className="flex items-start gap-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" /> {f}
                  </li>
                ))}
              </ul>
              {plan.canPay ? (
                <ChoosePlanAndPay plan={plan} />
              ) : (
                <Button asChild className="w-full">
                  <Link href="/pricing">See plans</Link>
                </Button>
              )}
            </DialogBody>
          </DialogContent>
        </Dialog>
      )}
      {/* Paid while the dialog was open: go straight on to the upload. */}
      <PaidWatcher active={upgrade && !needsPlan} onPaid={() => (setUpgrade(false), setOpen(true))} />
    </>
  );
}

/** Shown in the demo instead of a paid feature. */
function DemoOnlyNote({ open, onOpenChange, feature }: { open: boolean; onOpenChange: (o: boolean) => void; feature: string }) {
  const [leaving, setLeaving] = useState(false);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Crown className="h-5 w-5 text-amber-500" /> Not available in the demo
          </DialogTitle>
          <DialogDescription>
            {feature} is part of the General and Business plans, so it&apos;s turned off in the demo. Exit the demo to use it in your own account.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Keep exploring
          </Button>
          <Button
            disabled={leaving}
            onClick={async () => {
              setLeaving(true);
              try {
                await exitDemo();
              } catch (err) {
                toast.error(errorMessage(err));
                setLeaving(false);
              }
            }}
          >
            {leaving ? <Loader2 className="animate-spin" /> : <FlaskConical />} Exit demo
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PaidWatcher({ active, onPaid }: { active: boolean; onPaid: () => void }) {
  useEffect(() => {
    if (active) onPaid();
  }, [active, onPaid]);
  return null;
}

type Stage =
  | { kind: "pick"; error?: string }
  | { kind: "reading" }
  | { kind: "password"; wrong: boolean }
  | { kind: "review" };

export function StatementImportDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useTerms();
  const { money, dateFormat } = useFormat();
  const { data: categories = [] } = useCategories();
  const normal = useMemo(() => categories.filter((c) => c.type === "NORMAL"), [categories]);
  const bankDebits = normal.find((c) => c.name.trim().toLowerCase() === BANK_DEBITS.name.toLowerCase());
  // Until it exists, "Bank Debits" is offered first in the list and made when saving.
  const choices = useMemo(
    () => (bankDebits ? normal : [{ ...BANK_DEBITS, id: NEW_BANK_DEBITS, code: "new" } as unknown as Category, ...normal]),
    [bankDebits, normal],
  );
  const createCategory = useCreateCategory();
  const cutoff = retentionCutoffKey();
  const today = todayKey();
  const { data: points = [] } = useExpensePoints({ from: cutoff, to: today }, { enabled: open });
  const { data: cash = [] } = useCash();
  const createExpenses = useCreateExpenses();
  const saveCash = useSaveCash();
  const dashboardRange = useDateRange("dashboard");
  const expensesRange = useDateRange("expenses");

  const inputRef = useRef<HTMLInputElement>(null);
  const [stage, setStage] = useState<Stage>({ kind: "pick" });
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [result, setResult] = useState<StatementResult | null>(null);
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [bank, setBank] = useState("");
  const [defaultCat, setDefaultCat] = useState("");
  const [tab, setTab] = useState<"debit" | "credit">("debit");
  const [saving, setSaving] = useState<{ done: number; total: number } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [visible, setVisible] = useState(PAGE);

  const reset = () => {
    setStage({ kind: "pick" });
    setFile(null);
    setPassword("");
    setResult(null);
    setRows([]);
    setBank("");
    setTab("debit");
    setSaving(null);
    setVisible(PAGE);
  };

  const read = async (f: File | undefined | null, pw?: string) => {
    if (!f) return;
    if (f.size > MAX_FILE_BYTES) return setStage({ kind: "pick", error: "This file is larger than 25 MB." });
    setFile(f);
    setStage({ kind: "reading" });
    try {
      const { table, context } = await readStatementFile(f, pw);
      const r = parseStatementTable(table, { today, cutoff, context: `${f.name} ${context}` });
      // Already in the app? Same date + amount (and for money in, same start date + amount).
      const have = new Set(points.map((p) => `${p.expenseDate}|${p.amount}`));
      const haveIn = new Set(cash.map((c) => `${c.startDate}|${c.amount}`));
      // Every expense starts in "Bank Debits"; each row can be moved to any other category.
      setDefaultCat(bankDebits?.id ?? NEW_BANK_DEBITS);
      // The opening balance is money that was already in the account: it's added as money in, first in its tab.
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
      console.error("statement reading failed", e);
      setStage({ kind: "pick", error: errorMessage(e) });
    } finally {
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const update = useCallback((id: string, patch: Partial<ReviewRow>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r))), []);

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
    if (problems.length) return toast.error(problems[0]);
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
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (busy) return;
        onOpenChange(o);
        if (!o) reset();
      }}
    >
      <DialogContent size="xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Landmark className="h-5 w-5 text-primary" /> Upload bank statement
          </DialogTitle>
          <DialogDescription>
            Debits become expenses and credits become money added to the bank. You can check and edit every row before saving.
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-4 pb-5">
          {(stage.kind === "pick" || stage.kind === "reading") && (
            <>
              <button
                type="button"
                disabled={stage.kind === "reading"}
                onClick={() => inputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  void read(e.dataTransfer.files?.[0]);
                }}
                className={cn(
                  "flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors hover:border-primary/60 hover:bg-primary/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  dragOver && "border-primary bg-primary/5",
                )}
              >
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                  {stage.kind === "reading" ? <Loader2 className="h-5 w-5 animate-spin" /> : <Upload className="h-5 w-5" />}
                </span>
                <span className="text-sm font-medium">{stage.kind === "reading" ? `Reading ${file?.name}…` : "Drop your statement here, or click to choose"}</span>
                <span className="text-xs text-muted-foreground">PDF, Excel or CSV from your net banking or bank app</span>
              </button>
              {stage.kind === "pick" && stage.error && (
                <div role="alert" className="flex gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm">
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                  <div className="min-w-0">
                    <p className="font-medium text-destructive">Couldn&apos;t read {file?.name ?? "the file"}</p>
                    <p className="mt-0.5 text-muted-foreground">{stage.error}</p>
                  </div>
                </div>
              )}
              <ul className="space-y-1.5 text-xs text-muted-foreground">
                <li className="flex gap-2">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-success" /> Read on your device. The statement is never uploaded or shared.
                </li>
                <li className="flex gap-2">
                  <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" /> Only the last 13 months are added. Older rows are left out.
                </li>
              </ul>
            </>
          )}
          <input ref={inputRef} type="file" accept={STATEMENT_ACCEPT} className="hidden" onChange={(e) => void read(e.target.files?.[0])} />

          {stage.kind === "password" && (
            <form
              className="space-y-3 rounded-xl border p-4"
              onSubmit={(e) => {
                e.preventDefault();
                void read(file, password);
              }}
            >
              <p className="flex items-center gap-2 text-sm font-medium">
                <KeyRound className="h-4 w-4 text-primary" /> {file?.name} is password-protected
              </p>
              <p className="text-xs text-muted-foreground">
                Banks usually lock statements with a password such as part of your name and date of birth, or your customer ID. It&apos;s used only on this device to
                open the file.
              </p>
              <Field label="PDF password" htmlFor="stmt-pw" error={stage.wrong ? "That password didn't open the PDF. Try again." : undefined}>
                <Input id="stmt-pw" type="password" autoFocus autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={stage.wrong} />
              </Field>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" onClick={reset}>
                  Choose another file
                </Button>
                <Button type="submit" disabled={!password}>
                  Open
                </Button>
              </div>
            </form>
          )}

          {stage.kind === "review" && result && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/30 px-3 py-2.5">
                <p className="min-w-0 truncate text-sm font-medium" title={file?.name}>
                  {file?.name}
                </p>
                <Button variant="ghost" size="xs" onClick={reset} disabled={busy}>
                  Change file
                </Button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 [&>*]:min-w-0">
                <BankNameField id="stmt-bank" label="Bank account: expenses are paid from it, credits go into it" value={bank} onChange={setBank} />
                <Field label={`${t.Category} for expenses`} htmlFor="stmt-cat" hint={`Every expense goes here unless you pick another ${t.category} on its row.`}>
                  <CategorySelect id="stmt-cat" categories={choices} value={defaultCat || null} onChange={setDefaultCat} invalid={!defaultCat && chosenDebits.length > 0} />
                </Field>
              </div>

              <div role="note" className="flex gap-3 rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                <div className="min-w-0">
                  <p className="font-medium">These entries were read automatically and can have mistakes</p>
                  <p className="mt-0.5 text-muted-foreground">
                    Before saving, check that every date, name, amount and {t.category} is correct.
                  </p>
                </div>
              </div>

              <Notes result={result} />

              <div className="rounded-xl border">
                <div className="flex flex-wrap items-center gap-2 border-b p-2">
                  <div role="tablist" className="grid flex-1 grid-cols-2 gap-1 rounded-lg bg-muted/60 p-1 sm:max-w-md">
                    {(
                      [
                        ["debit", "Expenses", ArrowUpRight, debits, chosenDebits],
                        ["credit", "Money in", ArrowDownLeft, credits, chosenCredits],
                      ] as const
                    ).map(([key, label, Icon, all, chosen]) => (
                      <button
                        key={key}
                        type="button"
                        role="tab"
                        aria-selected={tab === key}
                        onClick={() => {
                          setTab(key);
                          setVisible(PAGE);
                        }}
                        className={cn(
                          "flex min-w-0 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors",
                          tab === key ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        <Icon className={cn("h-3.5 w-3.5 shrink-0", key === "debit" ? "text-destructive" : "text-success")} />
                        <span className="truncate">
                          {label} · {chosen.length}/{all.length}
                        </span>
                      </button>
                    ))}
                  </div>
                  <label className="ml-auto flex items-center gap-2 px-1 text-xs text-muted-foreground">
                    <Checkbox
                      checked={allOn ? true : someOn ? "indeterminate" : false}
                      onCheckedChange={(v) => setRows((rs) => rs.map((r) => (r.type === tab ? { ...r, include: v === true } : r)))}
                      aria-label="Select all"
                    />
                    All
                  </label>
                </div>

                {shown.length === 0 ? (
                  <p className="px-4 py-10 text-center text-sm text-muted-foreground">{tab === "debit" ? "No debits in the last 13 months." : "No credits in the last 13 months."}</p>
                ) : (
                  <>
                    <div className="hidden grid-cols-[1.25rem_9.5rem_minmax(0,1fr)_13rem_8rem] gap-3 border-b bg-muted/40 px-3 py-2 text-xs font-medium uppercase tracking-wide text-muted-foreground lg:grid">
                      <span />
                      <span>Date</span>
                      <span>Particular</span>
                      <span>{tab === "debit" ? t.Category : ""}</span>
                      <span className="text-right">Amount</span>
                    </div>
                    <ul className="divide-y">
                      {shown.slice(0, visible).map((r) => (
                        <Row key={r.id} row={r} categories={choices} defaultCat={defaultCat} cutoff={cutoff} today={today} onChange={update} />
                      ))}
                    </ul>
                    {shown.length > visible && (
                      <div className="border-t p-2 text-center">
                        <Button variant="ghost" size="sm" onClick={() => setVisible((v) => v + PAGE * 2)}>
                          Show more ({shown.length - visible} left)
                        </Button>
                      </div>
                    )}
                  </>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t bg-muted/30 px-3 py-2 text-sm text-muted-foreground">
                  <span>
                    Expenses <span className="tabular font-semibold text-foreground">{money(sumMoney(chosenDebits.map((r) => r.amount)))}</span>
                  </span>
                  <span>
                    Money in <span className="tabular font-semibold text-foreground">{money(sumMoney(chosenCredits.map((r) => r.amount)))}</span>
                  </span>
                </div>
              </div>
            </>
          )}
        </DialogBody>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          {stage.kind === "review" && (
            <Button type="button" onClick={save} loading={busy} disabled={!chosenDebits.length && !chosenCredits.length}>
              {saving
                ? `Saving ${saving.done}/${saving.total}…`
                : `Add ${[chosenDebits.length && pluralize(chosenDebits.length, "expense"), chosenCredits.length && pluralize(chosenCredits.length, "credit")].filter(Boolean).join(" & ") || "entries"}`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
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
  const info = [
    "Money in is added to the bank account in Account, and counts in its balance from its date until the end of this month.",
    "Rows with the same date and amount as an entry you already have are unticked.",
  ];
  return (
    <ul className="space-y-1 text-xs text-muted-foreground">
      {[...notes, ...info].map((n) => (
        <li key={n} className="flex gap-2">
          <AlertTriangle className={cn("mt-px h-3.5 w-3.5 shrink-0", info.includes(n) ? "text-muted-foreground" : "text-warning")} /> {n}
        </li>
      ))}
    </ul>
  );
}


const Row = memo(function Row({
  row: r,
  categories,
  defaultCat,
  cutoff,
  today,
  onChange,
}: {
  row: ReviewRow;
  categories: Category[];
  defaultCat: string;
  cutoff: string;
  today: string;
  onChange: (id: string, patch: Partial<ReviewRow>) => void;
}) {
  const debit = r.type === "debit";
  return (
    <li
      className={cn(
        // Phones: tick + name + amount, then date + category below. Large screens: one line, like a table.
        "grid grid-cols-[1.25rem_minmax(0,1fr)_7.5rem] items-start gap-x-3 gap-y-2 px-3 py-3 transition-opacity lg:grid-cols-[1.25rem_9.5rem_minmax(0,1fr)_13rem_8rem] lg:items-center lg:py-2.5",
        !r.include && "opacity-50",
      )}
    >
      <div className="flex h-10 items-center lg:order-1">
        <Checkbox checked={r.include} onCheckedChange={(v) => onChange(r.id, { include: v === true })} aria-label={`Include ${r.particular}`} />
      </div>
      {/* Phones: date and category share the second line. Large screens: their own columns. */}
      <div className={cn("order-last col-span-2 col-start-2 grid gap-2 lg:contents", debit ? "grid-cols-2" : "grid-cols-1")}>
        <Input
          aria-label="Date"
          type="date"
          min={cutoff}
          max={today}
          value={r.date}
          onChange={(e) => onChange(r.id, { date: e.target.value })}
          className="min-w-0 lg:order-2"
        />
        {debit ? (
          <div className="min-w-0 lg:order-4">
            <CategorySelect categories={categories} value={r.categoryId || defaultCat || null} onChange={(v) => onChange(r.id, { categoryId: v })} />
          </div>
        ) : (
          <span className="hidden lg:order-4 lg:block" />
        )}
      </div>
      <div className="min-w-0 lg:order-3">
        <Input aria-label="Particular" value={r.particular} maxLength={debit ? 120 : 60} onChange={(e) => onChange(r.id, { particular: e.target.value })} title={r.narration} />
        <div className="mt-1 flex min-w-0 items-center gap-1.5">
          <p className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground" title={r.narration}>
            {r.narration}
          </p>
          {r.unsure && <span className="shrink-0 rounded-full bg-warning/15 px-2 py-0.5 text-[11px] font-medium text-warning">Check</span>}
          {r.duplicate && <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">Already added?</span>}
        </div>
      </div>
      <div className="relative lg:order-5">
        <span className={cn("pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold", debit ? "text-destructive" : "text-success")}>
          {debit ? "−" : "+"}
        </span>
        <Input
          aria-label="Amount"
          type="number"
          inputMode="decimal"
          step="0.01"
          min="0"
          value={Number.isFinite(r.amount) ? r.amount : ""}
          onChange={(e) => onChange(r.id, { amount: e.target.value === "" ? NaN : Number(e.target.value) })}
          className="tabular pl-7 text-right"
        />
      </div>
    </li>
  );
});
