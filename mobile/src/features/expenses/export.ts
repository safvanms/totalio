import { File, Paths } from "expo-file-system";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import * as XLSX from "xlsx";
import type { ExportTable } from "@/lib/export";
import { amountLast } from "@/lib/export-order";
import { A4 } from "~/features/data/files";
import { reportDocument } from "~/features/data/report-pages";

/*
 * The website's src/lib/export.ts for phones: the same report tables become a CSV,
 * an Excel workbook or a PDF, written to the cache and handed to the share sheet.
 * (@/lib/export itself pulls in browser-only libraries, so only its types are shared.)
 */

export type ExportFormat = "csv" | "xlsx" | "pdf";

function csvCell(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return "";
  const s = String(v);
  // Neutralise spreadsheet formula injection, then quote when needed.
  const safe = /^[=+\-@\t\r]/.test(s) && typeof v === "string" ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

const moneyNum = (v: unknown): number | string => (typeof v === "number" ? Math.round(v * 100) / 100 : ((v as string) ?? ""));

export function toCSV(tables: ExportTable[]): string {
  const parts: string[] = [];
  for (const t of tables) {
    const lines: string[] = [];
    if (tables.length > 1 || t.subtitle) lines.push(csvCell(t.title));
    if (t.subtitle) lines.push(csvCell(t.subtitle));
    lines.push(t.columns.map((c) => csvCell(c.header)).join(","));
    for (const r of [...t.rows, ...(t.footer ? [t.footer] : [])]) {
      lines.push(t.columns.map((c) => csvCell(c.money ? (moneyNum(r[c.key]) as number) : r[c.key])).join(","));
    }
    parts.push(lines.join("\r\n"));
  }
  return parts.join("\r\n\r\n");
}

function workbook(tables: ExportTable[], currencySymbol: string): Uint8Array {
  const wb = XLSX.utils.book_new();
  const used = new Set<string>();
  for (const t of tables) {
    let name = t.title.replace(/[\\/?*[\]:]/g, " ").slice(0, 28).trim() || "Sheet";
    let n = 2;
    while (used.has(name)) name = `${name.slice(0, 25)} ${n++}`;
    used.add(name);
    const aoa: (string | number)[][] = [[t.title]];
    if (t.subtitle) aoa.push([t.subtitle]);
    aoa.push([]);
    const headerRow = aoa.length;
    aoa.push(t.columns.map((c) => c.header));
    for (const r of [...t.rows, ...(t.footer ? [t.footer] : [])]) aoa.push(t.columns.map((c) => (r[c.key] ?? "") as string | number));
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const fmt = `"${currencySymbol}"#,##0.00`;
    t.columns.forEach((c, ci) => {
      if (!c.money) return;
      for (let ri = headerRow + 1; ri < aoa.length; ri++) {
        const cell = ws[XLSX.utils.encode_cell({ r: ri, c: ci })];
        if (cell && typeof cell.v === "number") cell.z = fmt;
      }
    });
    ws["!cols"] = t.columns.map((c) => ({ wch: Math.min(Math.max(c.header.length, ...t.rows.slice(0, 500).map((r) => String(r[c.key] ?? "").length)) + 4, 48) }));
    XLSX.utils.book_append_sheet(wb, ws, name);
  }
  return XLSX.write(wb, { type: "array", bookType: "xlsx" }) as Uint8Array;
}

/** The PDF: the report template on every page (see features/data/report-pages.ts). */
function html(tables: ExportTable[], formatMoney: (n: number) => string, heading: string, period?: string) {
  return reportDocument(tables, { heading, period, money: formatMoney });
}

const MIME = {
  csv: ["text/csv", "public.comma-separated-values-text"],
  xlsx: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "org.openxmlformats.spreadsheetml.sheet"],
  pdf: ["application/pdf", "com.adobe.pdf"],
} as const;

/** Builds the file and opens the share sheet (save to Files, mail, WhatsApp…). */
export async function runExport(format: ExportFormat, tables: ExportTable[], filename: string, opts: { formatMoney: (n: number) => string; currencySymbol: string; heading: string; period?: string }) {
  tables = amountLast(tables);
  let uri: string;
  if (format === "pdf") {
    const out = await Print.printToFileAsync({ html: html(tables, opts.formatMoney, opts.heading, opts.period), ...A4 });
    const file = new File(Paths.cache, `${filename}.pdf`);
    file.create({ overwrite: true });
    await file.write(await new File(out.uri).bytes());
    uri = file.uri;
  } else {
    const file = new File(Paths.cache, `${filename}.${format}`);
    file.create({ overwrite: true });
    if (format === "csv") await file.write("\uFEFF" + toCSV(tables));
    else await file.write(workbook(tables, opts.currencySymbol));
    uri = file.uri;
  }
  const [mimeType, UTI] = MIME[format];
  if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing isn't available on this device.");
  await Sharing.shareAsync(uri, { mimeType, UTI, dialogTitle: opts.heading });
}
