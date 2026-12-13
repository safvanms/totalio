import * as React from "react";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import {
  AlertTriangle,
  CalendarRange,
  Calculator,
  CheckCircle2,
  Download,
  FileDown,
  FileJson,
  FileSpreadsheet,
  FileText,
  Layers,
  Receipt,
  Sheet,
  Upload,
  Wallet,
  XCircle,
  type LucideIcon,
} from "lucide-react-native";
import {
  backupToCsv,
  backupToRecords,
  CASH_COLUMNS,
  CATEGORY_COLUMNS,
  EXPENSE_COLUMNS,
  importFromCsvText,
  importFromJson,
  recordsToBackup,
  SETTING_COLUMNS,
  splitTaggedRecords,
  tableToRecords,
  type Cell,
  type ImportResult,
} from "@/lib/data-file";
import type { ExportTable } from "@/lib/export";
import { formulaToString } from "@/lib/formula";
import type { FormulaToken } from "@/lib/formula/tokens";
import { describeRange, formatDateKey, RETENTION_MONTHS, retentionCutoffKey } from "@/lib/dates";
import type { Backup } from "@/lib/validation";
import { Badge, Button, Dialog, Icon, Text, toast, type ButtonProps } from "~/components/ui";
import { fetchBackup, useDataAction } from "~/hooks/use-data";
import { useFormat } from "~/hooks/use-settings";
import { errorMessage } from "~/lib/api";
import { cn, pluralize } from "~/lib/utils";
import { pdfPage, readWorkbook, saveAndShare, shareHtmlAsPdf, tablesToHtml, workbookBytes } from "./files";

/* The website's components/data/data-transfer.tsx: export everything / import a Totalio file. */

/* Export ---------------------------------------------------------------- */

const HEADERS: Record<string, string> = {
  title: "Title",
  start_date: "Start Date",
  end_date: "End Date",
  note: "Note",
  code: "Code",
  name: "Name",
  type: "Type",
  formula: "Formula",
  color: "Color",
  icon: "Icon",
  description: "Description",
  created_at: "Created At",
  id: "ID",
  date: "Date",
  category_code: "Category Code",
  category_name: "Category Name",
  particular: "Particular",
  amount: "Amount",
  notes: "Notes",
  key: "Key",
  value: "Value",
};

/** Same sheets and columns as the website's backupToXlsx, so the file imports back exactly. */
function backupToXlsxBytes(b: Backup): Uint8Array {
  const { categories, expenses, settings, cash } = backupToRecords(b);
  const sheet = (name: string, cols: readonly string[], rows: Record<string, Cell>[]) => ({
    name,
    rows: [cols.map((c) => HEADERS[c] ?? c), ...rows.map((r) => cols.map((c) => (r[c] instanceof Date ? (r[c] as Date).toISOString() : (r[c] ?? ""))))],
  });
  return workbookBytes([
    sheet("Expenses", EXPENSE_COLUMNS, expenses),
    sheet("Categories", CATEGORY_COLUMNS, categories),
    sheet("Settings", SETTING_COLUMNS, settings),
    ...(cash.length ? [sheet("Cash", CASH_COLUMNS, cash)] : []),
  ]);
}

function backupTables(b: Backup, dateFormat: string): ExportTable[] {
  const byId = new Map(b.categories.map((c) => [c.id, c]));
  return [
    {
      title: "Categories",
      columns: [
        { key: "code", header: "Code" },
        { key: "name", header: "Name" },
        { key: "type", header: "Type" },
        { key: "formula", header: "Formula" },
      ],
      rows: b.categories.map((c) => ({
        code: c.code,
        name: c.name,
        type: c.type === "CALCULATED" ? "Calculated" : "Normal",
        formula: c.formula ? formulaToString(c.formula as FormulaToken[], (id) => byId.get(id)?.code ?? "?") : "",
      })),
    },
    {
      title: "Expenses",
      columns: [
        { key: "date", header: "Date" },
        { key: "category", header: "Category" },
        { key: "particular", header: "Particular" },
        { key: "amount", header: "Amount", money: true },
      ],
      rows: b.expenses.map((e) => ({ date: formatDateKey(e.expenseDate, dateFormat), category: byId.get(e.categoryId)?.name ?? "", particular: e.particular, amount: e.amount })),
      footer: { date: "Total", amount: b.expenses.reduce((s, e) => s + Math.round(e.amount * 100), 0) / 100 },
    },
  ];
}

/** Every record in an import file (including entries older than the 13 months Totalio keeps), for a readable PDF copy. */
function fullFileTables(b: Backup, dateFormat: string, cutoff: string): ExportTable[] {
  const byId = new Map(b.categories.map((c) => [c.id, c]));
  const fmt = (k: string) => (k ? formatDateKey(k.slice(0, 10), dateFormat) : "");
  const cents = (xs: number[]) => xs.reduce((s, n) => s + Math.round(n * 100), 0) / 100;
  const expenses = [...b.expenses].sort((x, y) => x.expenseDate.localeCompare(y.expenseDate));
  const old = expenses.filter((e) => e.expenseDate < cutoff);
  const years = new Map<string, { n: number; amounts: number[] }>();
  for (const e of expenses) {
    const y = e.expenseDate.slice(0, 4);
    const g = years.get(y) ?? { n: 0, amounts: [] };
    g.n++;
    g.amounts.push(e.amount);
    years.set(y, g);
  }
  const tables: ExportTable[] = [
    {
      title: "Summary",
      subtitle: `${pluralize(expenses.length, "expense")} in this file${old.length ? ` · ${old.length} dated before ${fmt(cutoff)} (not kept in Totalio)` : ""}`,
      columns: [
        { key: "year", header: "Year" },
        { key: "count", header: "Entries", numeric: true },
        { key: "amount", header: "Total", money: true },
      ],
      rows: [...years.entries()].map(([year, g]) => ({ year, count: g.n, amount: cents(g.amounts) })),
      footer: { year: "Total", count: expenses.length, amount: cents(expenses.map((e) => e.amount)) },
    },
    {
      title: "Expenses",
      subtitle: "Every expense in the file, oldest first",
      columns: [
        { key: "date", header: "Date" },
        { key: "category", header: "Category" },
        { key: "particular", header: "Particular" },
        { key: "amount", header: "Amount", money: true },
        { key: "source", header: "Paid from" },
        { key: "description", header: "Description" },
        { key: "notes", header: "Notes" },
      ],
      rows: expenses.map((e) => {
        const c = byId.get(e.categoryId);
        return {
          date: fmt(e.expenseDate),
          category: c ? `${c.code} ${c.name}` : e.categoryId,
          particular: e.particular,
          amount: e.amount,
          source: e.bankName || (e.sourceType === "BANK" ? "Bank" : "Cash"),
          description: e.description ?? "",
          notes: e.notes ?? "",
        };
      }),
      footer: { date: "Total", amount: cents(expenses.map((e) => e.amount)) },
    },
    ...backupTables(b, dateFormat).filter((t) => t.title === "Categories"),
  ];
  if (b.cash?.length) {
    tables.push({
      title: "Money added",
      columns: [
        { key: "title", header: "Title" },
        { key: "from", header: "From" },
        { key: "to", header: "To" },
        { key: "amount", header: "Amount", money: true },
        { key: "source", header: "Kept in" },
        { key: "note", header: "Note" },
      ],
      rows: [...b.cash]
        .sort((x, y) => x.startDate.localeCompare(y.startDate))
        .map((c) => ({ title: c.title, from: fmt(c.startDate), to: fmt(c.endDate), amount: c.amount, source: c.bankName || "Cash in hand", note: c.note ?? "" })),
      footer: { title: "Total", amount: cents(b.cash.map((c) => c.amount)) },
    });
  }
  if (b.loans?.length) {
    tables.push({
      title: "Borrowing & lending",
      columns: [
        { key: "type", header: "Type" },
        { key: "person", header: "Person" },
        { key: "date", header: "Date" },
        { key: "due", header: "Due" },
        { key: "amount", header: "Amount", money: true },
        { key: "repaid", header: "Repaid", money: true },
        { key: "note", header: "Note" },
      ],
      rows: b.loans.map((l) => ({
        type: l.type === "BORROWED" ? "Borrowed" : "Lent",
        person: l.person,
        date: fmt(l.loanDate),
        due: l.dueDate ? fmt(l.dueDate) : "",
        amount: l.amount,
        repaid: l.repaid ?? 0,
        note: l.note ?? "",
      })),
    });
  }
  return tables;
}

type ExportFormat = "csv" | "xlsx" | "json" | "pdf";

async function exportBackup(format: ExportFormat, b: Backup, dateFormat: string, money: (n: number) => string) {
  const stamp = new Date().toISOString().slice(0, 10);
  if (format === "pdf") return shareHtmlAsPdf(pdfPage("Totalio – all data", tablesToHtml(backupTables(b, dateFormat), money)), `totalio-report-${stamp}`, "Export data");
  const name = `totalio-data-${stamp}`;
  if (format === "json") return saveAndShare(name, "json", JSON.stringify(b, null, 2), "Export data");
  if (format === "csv") return saveAndShare(name, "csv", backupToCsv(b), "Export data");
  return saveAndShare(name, "xlsx", backupToXlsxBytes(b), "Export data");
}

function OptionRow({ icon, title, hint, onPress, disabled }: { icon: LucideIcon; title: string; hint?: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} className={cn("flex-row items-center gap-3 rounded-lg px-2 py-3 active:bg-accent", disabled && "opacity-50")}>
      <Icon as={icon} size={18} className="text-muted-foreground" />
      <View className="min-w-0 flex-1">
        <Text className="text-[15px]">{title}</Text>
        {hint ? <Text className="text-xs text-muted-foreground">{hint}</Text> : null}
      </View>
    </Pressable>
  );
}

/** Exports everything in a format that can be imported back exactly. */
export function DataExportMenu({ label = "Export data", variant = "outline", size = "sm" }: { label?: string; variant?: ButtonProps["variant"]; size?: ButtonProps["size"] }) {
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const { money, dateFormat } = useFormat();

  const run = async (format: ExportFormat) => {
    setOpen(false);
    setBusy(true);
    try {
      const backup = await fetchBackup();
      await exportBackup(format, backup, dateFormat, (n) => money(n));
      toast.success(`Exported ${pluralize(backup.categories.length, "category", "categories")} and ${pluralize(backup.expenses.length, "expense")}`);
    } catch (e) {
      toast.error(`Export failed: ${errorMessage(e)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button variant={variant} size={size} loading={busy} icon={busy ? undefined : Download} onPress={() => setOpen(true)}>
        {label}
      </Button>
      <Dialog open={open} onOpenChange={setOpen} title={label} size="sm">
        <Text className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Re-importable (everything)</Text>
        <View>
          <OptionRow icon={FileText} title="CSV (.csv)" hint="Opens in Excel, Sheets, Numbers" onPress={() => run("csv")} />
          <OptionRow icon={FileSpreadsheet} title="Excel (.xlsx)" hint="Sheets for expenses, categories, settings" onPress={() => run("xlsx")} />
          <OptionRow icon={FileJson} title="JSON backup (.json)" hint="Exact machine-readable copy" onPress={() => run("json")} />
        </View>
        <View className="h-px bg-border" />
        <Text className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">For reading &amp; printing</Text>
        <OptionRow icon={Sheet} title="PDF report (not importable)" onPress={() => run("pdf")} />
      </Dialog>
    </>
  );
}

/* Import ---------------------------------------------------------------- */

const IMPORT_TYPES = ["text/csv", "text/comma-separated-values", "text/plain", "application/json", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/octet-stream", "*/*"];

/** The website's importFromXlsx, with SheetJS instead of ExcelJS. */
function importFromXlsxBytes(bytes: Uint8Array, opts: { dateFormat?: string }): ImportResult {
  const sheets = readWorkbook(bytes);
  const table = (name: string): Cell[][] | null => sheets.find((s) => s.name.trim().toLowerCase() === name.toLowerCase())?.rows ?? null;
  const exp = table("Expenses");
  const cat = table("Categories");
  if (exp || cat) {
    const settings = table("Settings");
    const cash = table("Cash");
    return recordsToBackup(
      {
        expenses: exp ? tableToRecords(exp) : [],
        categories: cat ? tableToRecords(cat, ["name", "type"]) : [],
        settings: settings ? tableToRecords(settings, ["key", "value"]) : [],
        cash: cash ? tableToRecords(cash, ["title", "amount"]) : [],
      },
      opts,
    );
  }
  const first = sheets[0];
  if (!first) throw new Error("The workbook is empty.");
  const records = tableToRecords(first.rows);
  if (!records.length) throw new Error("No data found. The sheet needs a header row with columns such as Particular and Amount.");
  return recordsToBackup(splitTaggedRecords(records), opts);
}

async function readImportAsset(asset: DocumentPicker.DocumentPickerAsset, opts: { dateFormat?: string }): Promise<ImportResult> {
  const ext = asset.name.toLowerCase().split(".").pop();
  if ((asset.size ?? 0) > 50 * 1024 * 1024) throw new Error("The file is larger than 50 MB.");
  const file = new File(asset.uri);
  if (ext === "json") {
    try {
      return importFromJson(JSON.parse(await file.text()));
    } catch (e) {
      throw e instanceof SyntaxError ? new Error("The file is not valid JSON.") : e;
    }
  }
  if (ext === "csv" || ext === "txt") return importFromCsvText(await file.text(), opts);
  if (ext === "xlsx") return importFromXlsxBytes(await file.bytes(), opts);
  if (ext === "pdf") throw new Error("PDF files are for reading and printing only and can't be imported. Use a CSV, Excel or JSON export.");
  if (ext === "xls") throw new Error("Old .xls files aren't supported. Re-save the file as .xlsx or .csv.");
  throw new Error("Unsupported file type. Choose a .csv, .xlsx or .json file.");
}

type Mode = "replace" | "merge";

export function ImportDataButton({ label = "Import data", variant = "outline", size = "sm" }: { label?: string; variant?: ButtonProps["variant"]; size?: ButtonProps["size"] }) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button variant={variant} size={size} icon={Upload} onPress={() => setOpen(true)}>
        {label}
      </Button>
      <ImportDialog open={open} onOpenChange={setOpen} />
    </>
  );
}

export function ImportDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { money, dateFormat } = useFormat();
  const action = useDataAction();
  const [fileName, setFileName] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<ImportResult | null>(null);
  const [readError, setReadError] = React.useState<string | null>(null);
  const [reading, setReading] = React.useState(false);
  const [mode, setMode] = React.useState<Mode>("replace");
  const [pdfBusy, setPdfBusy] = React.useState(false);

  const reset = () => {
    setFileName(null);
    setResult(null);
    setReadError(null);
    setMode("replace");
  };

  const pick = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: IMPORT_TYPES, copyToCacheDirectory: true, multiple: false });
    if (r.canceled || !r.assets[0]) return;
    const asset = r.assets[0];
    setFileName(asset.name);
    setResult(null);
    setReadError(null);
    setReading(true);
    try {
      const res = await readImportAsset(asset, { dateFormat });
      setResult(res);
      setMode(res.kind === "expenses" ? "merge" : "replace");
    } catch (e) {
      setReadError(errorMessage(e));
    } finally {
      setReading(false);
    }
  };

  const confirm = async () => {
    if (!result) return;
    try {
      const r = await action.mutateAsync({ action: mode === "replace" ? "restore" : "merge", backup: result.backup });
      const older = r.olderLeftOut ? `. ${r.olderLeftOut} older than 13 months or in the future left out` : "";
      if (r.mode === "merge") {
        toast.success(
          `Imported ${pluralize(r.expenses ?? 0, "new expense")}` +
            (r.expensesSkipped ? `, skipped ${r.expensesSkipped} already present` : "") +
            (r.categoriesCreated ? `, added ${pluralize(r.categoriesCreated, "category", "categories")}` : "") +
            older,
        );
      } else {
        toast.success(`Restored ${pluralize(r.categories ?? 0, "category", "categories")} and ${pluralize(r.expenses ?? 0, "expense")}` + older);
      }
      onOpenChange(false);
      reset();
      router.replace("/dashboard");
    } catch {
      /* useDataAction shows the error */
    }
  };

  const s = result?.stats;
  const cutoff = retentionCutoffKey();
  const olderCount = result ? result.backup.expenses.filter((e) => e.expenseDate < cutoff).length + (result.backup.cash ?? []).filter((c) => c.endDate < cutoff).length : 0;
  const blocked = !result || result.errors.length > 0 || (result.stats.expenses === 0 && result.stats.categories === 0);

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) reset();
      }}
      size="lg"
      title="Import data"
      description="Restore a Totalio export (CSV, Excel or JSON), or add expenses from a spreadsheet. You'll see a preview before anything changes."
      footer={
        <>
          <Button variant="outline" onPress={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant={mode === "replace" ? "destructive" : "default"} onPress={confirm} disabled={blocked} loading={action.isPending}>
            {mode === "replace" ? "Replace & restore" : "Merge into my data"}
          </Button>
        </>
      }
    >
      {!result && (
        <Pressable
          onPress={pick}
          disabled={reading}
          className="items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border px-6 py-10 active:border-primary/60 active:bg-primary/5"
        >
          <View className="h-12 w-12 items-center justify-center rounded-2xl bg-primary/10">
            <Icon as={Upload} size={20} className="text-primary" />
          </View>
          <Text className="text-center text-sm font-medium">{reading ? `Reading ${fileName}…` : "Tap to choose a file"}</Text>
          <Text className="text-xs text-muted-foreground">.csv · .xlsx · .json — up to 50 MB</Text>
        </Pressable>
      )}

      {readError && (
        <View accessibilityRole="alert" className="flex-row gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-3">
          <Icon as={XCircle} size={16} className="mt-0.5 text-destructive" />
          <View className="min-w-0 flex-1">
            <Text className="text-sm font-medium text-destructive">Couldn&apos;t read {fileName}</Text>
            <Text className="mt-0.5 text-sm text-muted-foreground">{readError}</Text>
          </View>
        </View>
      )}

      {result && s && (
        <>
          <View className="flex-row flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/30 px-3 py-2.5">
            <Text numberOfLines={1} className="min-w-0 flex-1 text-sm font-medium">
              {fileName}
            </Text>
            <View className="flex-row items-center gap-2">
              <Badge variant={result.kind === "full" ? "default" : "secondary"}>{result.kind === "full" ? "Totalio data file" : "Expense list"}</Badge>
              <Button variant="ghost" size="xs" onPress={reset}>
                Change file
              </Button>
            </View>
          </View>

          <View className="flex-row flex-wrap gap-2">
            {(
              [
                { icon: Layers, label: "Categories", value: s.categories.toLocaleString() },
                { icon: Calculator, label: "Calculated", value: s.calculated.toLocaleString() },
                { icon: Receipt, label: "Expenses", value: s.expenses.toLocaleString() },
                { icon: Wallet, label: "Total amount", value: money(s.total) },
                { icon: CalendarRange, label: "Date range", value: s.from ? describeRange({ from: s.from, to: s.to }, dateFormat) : "—", wide: true },
              ] as { icon: LucideIcon; label: string; value: string; wide?: boolean }[]
            ).map((x) => (
              <View key={x.label} className={cn("min-w-0 rounded-xl border border-border p-3", x.wide ? "w-full" : "w-[48%]")}>
                <View className="flex-row items-center gap-1.5">
                  <Icon as={x.icon} size={14} className="text-muted-foreground" />
                  <Text className="text-xs text-muted-foreground">{x.label}</Text>
                </View>
                <Text numberOfLines={1} className="mt-1 text-sm font-semibold">
                  {x.value}
                </Text>
              </View>
            ))}
          </View>

          {s.expenses > 0 && (
            <View className={cn("gap-3 rounded-xl border p-3", olderCount ? "border-amber-500/40 bg-amber-500/10" : "border-border bg-muted/30")}>
              <View className="flex-row gap-3">
                <View className={cn("h-9 w-9 items-center justify-center rounded-lg", olderCount ? "bg-amber-500/15" : "bg-primary/10")}>
                  <Icon as={FileDown} size={16} className={olderCount ? "text-amber-600 dark:text-amber-400" : "text-primary"} />
                </View>
                <View className="min-w-0 flex-1">
                  <Text className="text-sm font-medium">{olderCount ? "Keep a copy of your older records" : "Keep a PDF copy of this file"}</Text>
                  <Text className="mt-0.5 text-xs text-muted-foreground">
                    {olderCount
                      ? `${pluralize(olderCount, "entry", "entries")} in this file ${olderCount === 1 ? "is" : "are"} older than the ${RETENTION_MONTHS} months Totalio keeps and won't be imported. Download the full data as a PDF to keep every expense and its details.`
                      : "Download every expense and its details from this file as a readable PDF."}
                  </Text>
                </View>
              </View>
              <Button
                variant={olderCount ? "default" : "outline"}
                size="sm"
                className="self-start"
                loading={pdfBusy}
                icon={pdfBusy ? undefined : Download}
                onPress={async () => {
                  setPdfBusy(true);
                  try {
                    const base = (fileName ?? "import").replace(/\.[^.]+$/, "");
                    await shareHtmlAsPdf(pdfPage(`Totalio - full data (${fileName ?? "file"})`, tablesToHtml(fullFileTables(result.backup, dateFormat, cutoff), (n) => money(n))), `totalio-full-data-${base}`);
                  } catch (e) {
                    toast.error(`Couldn't create the PDF: ${errorMessage(e)}`);
                  } finally {
                    setPdfBusy(false);
                  }
                }}
              >
                Download full data (PDF)
              </Button>
            </View>
          )}

          {result.errors.length > 0 && (
            <View accessibilityRole="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-3">
              <View className="flex-row items-center gap-2">
                <Icon as={XCircle} size={16} className="text-destructive" />
                <Text className="flex-1 text-sm font-medium text-destructive">Fix these problems in the file, then import again</Text>
              </View>
              <View className="mt-2 gap-1 pl-2">
                {result.errors.map((e, i) => (
                  <Text key={i} className="text-xs text-foreground/80">
                    • {e}
                  </Text>
                ))}
              </View>
            </View>
          )}
          {result.warnings.length > 0 && (
            <View className="gap-1 rounded-xl border border-warning/30 bg-warning/5 p-3">
              {result.warnings.map((w, i) => (
                <View key={i} className="flex-row gap-2">
                  <Icon as={AlertTriangle} size={14} className="mt-0.5 text-warning" />
                  <Text className="flex-1 text-xs text-foreground/80">{w}</Text>
                </View>
              ))}
            </View>
          )}

          {result.errors.length === 0 && (
            <View className="gap-2" accessibilityRole="radiogroup" accessibilityLabel="Import mode">
              {[
                { v: "replace" as const, title: "Replace everything", desc: "Restore exactly as exported. Your current categories and expenses are deleted first.", disabled: result.kind !== "full" },
                { v: "merge" as const, title: "Merge with my data", desc: "Keep current data, add what's new. Entries already present are skipped, so importing twice is safe.", disabled: false },
              ].map((o) => (
                <Pressable
                  key={o.v}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: mode === o.v, disabled: o.disabled }}
                  disabled={o.disabled}
                  onPress={() => setMode(o.v)}
                  className={cn("rounded-xl border border-border p-3 active:bg-accent/50", mode === o.v && "border-primary bg-primary/5", o.disabled && "opacity-50")}
                >
                  <View className="flex-row items-center gap-2">
                    {mode === o.v ? <Icon as={CheckCircle2} size={16} className="text-primary" /> : <View className="h-4 w-4 rounded-full border border-border" />}
                    <Text className="text-sm font-medium">{o.title}</Text>
                  </View>
                  <Text className="mt-1 text-xs text-muted-foreground">{o.disabled ? "Only available for full Totalio data files." : o.desc}</Text>
                </Pressable>
              ))}
            </View>
          )}
          {mode === "replace" && result.errors.length === 0 && (
            <Text className="text-xs text-muted-foreground">
              Tip: export your current data first if you might want it back.{s.hasSettings ? " Currency, date format and dashboard preferences from the file will be applied." : ""}
            </Text>
          )}
        </>
      )}
    </Dialog>
  );
}
