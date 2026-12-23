import { File, Paths } from "expo-file-system";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import * as XLSX from "xlsx";
import type { ExportColumn, ExportFormat, ExportTable } from "@/lib/export";
import { PDF_FOOTER_CSS, PDF_FRAME_CSS, pdfFramed } from "~/features/data/files";

/*
 * The website's src/lib/export.ts on the phone: the same tables become a CSV,
 * an Excel workbook (one sheet per table) or a PDF, saved to the app's cache
 * and handed to the share sheet (Files, Drive, Mail, WhatsApp…).
 */

export type { ExportFormat, ExportTable };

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

/** A fresh file in the cache (replacing an older export of the same name). */
function cacheFile(name: string) {
  const f = new File(Paths.cache, name);
  if (f.exists) f.delete();
  return f;
}

async function share(file: File, mimeType: string, UTI: string, dialogTitle: string) {
  if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing isn't available on this device.");
  await Sharing.shareAsync(file.uri, { mimeType, UTI, dialogTitle });
}

function workbook(tables: ExportTable[], currencySymbol: string) {
  const wb = XLSX.utils.book_new();
  const used = new Set<string>();
  const fmt = `"${currencySymbol}"#,##0.00`;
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
    const body = [...t.rows, ...(t.footer ? [t.footer] : [])];
    for (const r of body) aoa.push(t.columns.map((c) => (r[c.key] === null || r[c.key] === undefined ? "" : (r[c.key] as string | number))));
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    // Money cells as numbers with the currency format.
    body.forEach((r, ri) => {
      t.columns.forEach((c, ci) => {
        if (!c.money || typeof r[c.key] !== "number") return;
        const cell = ws[XLSX.utils.encode_cell({ r: headerRow + 1 + ri, c: ci })];
        if (cell) cell.z = fmt;
      });
    });
    ws["!cols"] = t.columns.map((c) => {
      const len = Math.max(c.header.length, ...t.rows.slice(0, 500).map((r) => String(r[c.key] ?? "").length));
      return { wch: Math.min(Math.max(len + 4, c.money ? 14 : 10), 48) };
    });
    XLSX.utils.book_append_sheet(wb, ws, name);
  }
  return wb;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function reportHtml(tables: ExportTable[], heading: string, formatMoney: (n: number) => string) {
  const cell = (c: ExportColumn, v: string | number | null | undefined) => (v === null || v === undefined ? "" : c.money && typeof v === "number" ? formatMoney(v) : String(v));
  const align = (c: ExportColumn) => (c.money || c.numeric ? "right" : "left");
  const body = tables
    .map(
      (t) => `
      <section>
        <h2>${esc(t.title)}</h2>
        ${t.subtitle ? `<p class="sub">${esc(t.subtitle)}</p>` : ""}
        <table>
          <thead><tr>${t.columns.map((c) => `<th style="text-align:${align(c)}">${esc(c.header)}</th>`).join("")}</tr></thead>
          <tbody>${t.rows.map((r) => `<tr>${t.columns.map((c) => `<td style="text-align:${align(c)}">${esc(cell(c, r[c.key]))}</td>`).join("")}</tr>`).join("")}</tbody>
          ${t.footer ? `<tfoot><tr>${t.columns.map((c) => `<td style="text-align:${align(c)}">${esc(cell(c, t.footer![c.key]))}</td>`).join("")}</tr></tfoot>` : ""}
        </table>
      </section>`,
    )
    .join("");
  return `<!DOCTYPE html><html><head><meta charset="utf-8" /><style>
    @page { margin: 36px 32px 18px; }
    ${PDF_FOOTER_CSS}
    ${PDF_FRAME_CSS}
    body { font-family: -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif; color: #1e1e28; font-size: 10px; }
    .brand { display: flex; align-items: center; justify-content: space-between; border-bottom: 2px solid #4F46E5; padding-bottom: 8px; margin-bottom: 14px; }
    .brand b { color: #4F46E5; font-size: 14px; letter-spacing: -0.2px; }
    h1 { font-size: 18px; margin: 0 0 2px; color: #111118; }
    .gen { color: #6e6e78; font-size: 9px; margin: 0 0 18px; }
    section { margin-bottom: 22px; page-break-inside: auto; }
    h2 { font-size: 12.5px; margin: 0 0 2px; }
    .sub { color: #6e6e78; font-size: 9px; margin: 0 0 6px; }
    table { width: 100%; border-collapse: collapse; }
    th { background: #4F46E5; color: #fff; font-weight: 600; padding: 5px 6px; }
    td { padding: 5px 6px; border-bottom: 1px solid #eceef3; }
    tbody tr:nth-child(even) td { background: #f7f7fb; }
    tfoot td { background: #f3ecfe; font-weight: 700; color: #14141e; }
    tr { page-break-inside: avoid; }
  </style></head><body>
    ${pdfFramed(`<div class="brand"><b>Totalio</b><span class="gen">www.totalio.in</span></div>
    <h1>${esc(heading)}</h1>
    <p class="gen">Generated ${esc(new Date().toLocaleString())}</p>
    ${body}`)}
  </body></html>`;
}

/** Builds the file and opens the share sheet. */
export async function runExport(
  format: ExportFormat,
  tables: ExportTable[],
  filename: string,
  opts: { formatMoney: (n: number) => string; currencySymbol: string; heading?: string },
) {
  const heading = opts.heading ?? "Totalio report";
  if (format === "csv") {
    const f = cacheFile(`${filename}.csv`);
    await f.write("﻿" + toCSV(tables));
    return share(f, "text/csv", "public.comma-separated-values-text", heading);
  }
  if (format === "xlsx") {
    const f = cacheFile(`${filename}.xlsx`);
    const b64 = XLSX.write(workbook(tables, opts.currencySymbol), { type: "base64", bookType: "xlsx" }) as string;
    await f.write(b64, { encoding: "base64" });
    return share(f, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "org.openxmlformats.spreadsheetml.sheet", heading);
  }
  const landscape = tables.some((t) => t.columns.length > 5);
  const { uri } = await Print.printToFileAsync({ html: reportHtml(tables, heading, opts.formatMoney), width: landscape ? 842 : 595, height: landscape ? 595 : 842 });
  const printed = new File(uri);
  const f = cacheFile(`${filename}.pdf`);
  await printed.move(f);
  return share(f, "application/pdf", "com.adobe.pdf", heading);
}
