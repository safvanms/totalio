"use client";

/**
 * Client-side report export. A report is a list of tables; CSV joins them
 * with blank lines, Excel puts each table on its own sheet, PDF renders each
 * as an auto-paginated table. Heavy libraries are loaded on demand.
 */

import { amountLast } from "./export-order";

export interface ExportColumn {
  key: string;
  header: string;
  /** numeric money column: right-aligned, 2-decimal number format */
  money?: boolean;
  /** numeric non-money column */
  numeric?: boolean;
}

export interface ExportTable {
  title: string;
  subtitle?: string;
  columns: ExportColumn[];
  rows: Record<string, string | number | null>[];
  /** optional totals row */
  footer?: Record<string, string | number | null>;
}

export type ExportFormat = "csv" | "xlsx" | "pdf";

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvCell(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return "";
  const s = String(v);
  // Neutralise spreadsheet formula injection, then quote when needed.
  const safe = /^[=+\-@\t\r]/.test(s) && typeof v === "string" ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function moneyNum(v: unknown): number | string {
  return typeof v === "number" ? Math.round(v * 100) / 100 : (v as string) ?? "";
}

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

export function exportCSV(tables: ExportTable[], filename: string) {
  download(new Blob(["﻿" + toCSV(tables)], { type: "text/csv;charset=utf-8" }), `${filename}.csv`);
}

export async function exportExcel(tables: ExportTable[], filename: string, currencySymbol = "") {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Totalio";
  wb.created = new Date();
  const used = new Set<string>();
  for (const t of tables) {
    let name = t.title.replace(/[\\/?*[\]:]/g, " ").slice(0, 28).trim() || "Sheet";
    let n = 2;
    while (used.has(name)) name = `${name.slice(0, 25)} ${n++}`;
    used.add(name);
    const ws = wb.addWorksheet(name);
    let rowIdx = 1;
    ws.getCell(rowIdx, 1).value = t.title;
    ws.getCell(rowIdx, 1).font = { bold: true, size: 14 };
    rowIdx++;
    if (t.subtitle) {
      ws.getCell(rowIdx, 1).value = t.subtitle;
      ws.getCell(rowIdx, 1).font = { color: { argb: "FF666666" } };
      rowIdx++;
    }
    rowIdx++;
    const header = ws.getRow(rowIdx);
    t.columns.forEach((c, i) => {
      const cell = header.getCell(i + 1);
      cell.value = c.header;
      cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF4F46E5" } };
      cell.alignment = { horizontal: c.money || c.numeric ? "right" : "left" };
    });
    rowIdx++;
    const fmt = `"${currencySymbol}"#,##0.00`;
    const write = (r: Record<string, string | number | null>, bold = false) => {
      const row = ws.getRow(rowIdx++);
      t.columns.forEach((c, i) => {
        const cell = row.getCell(i + 1);
        const v = r[c.key];
        cell.value = v === null || v === undefined ? "" : v;
        if (c.money && typeof v === "number") cell.numFmt = fmt;
        if (bold) cell.font = { bold: true };
      });
    };
    t.rows.forEach((r) => write(r));
    if (t.footer) write(t.footer, true);
    t.columns.forEach((c, i) => {
      const len = Math.max(c.header.length, ...t.rows.slice(0, 500).map((r) => String(r[c.key] ?? "").length));
      ws.getColumn(i + 1).width = Math.min(Math.max(len + 4, c.money ? 14 : 10), 48);
    });
  }
  const buf = await wb.xlsx.writeBuffer();
  download(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `${filename}.xlsx`);
}

/** How the PDF looks: `period` goes at the top right of every page. */
export type PdfLook = { period?: string };

export async function exportPDF(tables: ExportTable[], filename: string, formatMoney: (n: number) => string, heading = "Totalio report", look: PdfLook = {}) {
  const doc = await reportPdf(tables, formatMoney, heading, look);
  doc.save(`${filename}.pdf`);
}

/** The report PDF: A4 portrait, the Totalio letterhead on every page, the tables one after another. */
export async function reportPdf(tables: ExportTable[], formatMoney: (n: number) => string, heading = "Totalio report", look: PdfLook = {}) {
  tables = amountLast(tables);
  const { jsPDF } = await import("jspdf");
  const autoTable = (await import("jspdf-autotable")).default;
  // Always A4 portrait; wide tables get a smaller font instead of a landscape page.
  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const { applyPdfTemplate, PDF_BRAND, PDF_CONTENT_BOTTOM, PDF_CONTENT_TOP, PDF_MARGIN, PDF_TABLE_MARGIN } = await import("./pdf-template");
  const M = PDF_MARGIN;
  // Built-in PDF fonts can't render some currency glyphs (e.g. ₹); use the ISO-safe fallback.
  const safe = (s: string) => s.replace(/₹/g, "Rs.").replace(/[–—]/g, "-").replace(/−/g, "-").replace(/[^\x00-\xFF]/g, "");

  // Document title under the letterhead
  doc.setTextColor(17, 17, 24);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text(safe(heading), M, PDF_CONTENT_TOP + 8);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(110, 110, 120);
  doc.text(`Generated ${new Date().toLocaleString()}`, M, PDF_CONTENT_TOP + 22);
  doc.setTextColor(30, 30, 40);

  let y = PDF_CONTENT_TOP + 50;
  for (const [ti, t] of tables.entries()) {
    // The next table follows on the same page when its heading and a few rows fit; a long one flows on.
    const pageBottom = doc.internal.pageSize.getHeight() - PDF_CONTENT_BOTTOM;
    if (ti > 0 && y + 110 > pageBottom) {
      doc.addPage();
      y = PDF_CONTENT_TOP + 8;
    }
    doc.setFontSize(12);
    doc.setFont("helvetica", "bold");
    doc.text(safe(t.title), M, y);
    doc.setFont("helvetica", "normal");
    if (t.subtitle) {
      doc.setFontSize(9);
      doc.setTextColor(110, 110, 120);
      doc.text(safe(t.subtitle), M, y + 14);
      doc.setTextColor(30, 30, 40);
    }
    const cell = (c: ExportColumn, v: string | number | null | undefined) =>
      v === null || v === undefined ? "" : c.money && typeof v === "number" ? safe(formatMoney(v)) : safe(String(v));
    const halign = (c: ExportColumn) => (c.money || c.numeric ? ("right" as const) : ("left" as const));
    const wide = t.columns.length > 6;
    autoTable(doc, {
      startY: y + (t.subtitle ? 22 : 10),
      // Headings line up with their column (numbers on the right).
      head: [t.columns.map((c) => ({ content: safe(c.header), styles: { halign: halign(c) } }))],
      body: t.rows.map((r) => t.columns.map((c) => cell(c, r[c.key]))),
      foot: t.footer ? [t.columns.map((c) => ({ content: cell(c, t.footer![c.key]), styles: { halign: halign(c) } }))] : undefined,
      theme: "striped",
      styles: { fontSize: wide ? 7.5 : 8.5, cellPadding: wide ? 4 : 5, overflow: "linebreak" },
      rowPageBreak: "avoid",
      showFoot: "lastPage", // the totals row only once, at the end of the table
      headStyles: { fillColor: PDF_BRAND, textColor: 255 },
      footStyles: { fillColor: [243, 236, 254], textColor: [20, 20, 30], fontStyle: "bold" },
      columnStyles: Object.fromEntries(t.columns.map((c, i) => [i, { halign: halign(c) }])),
      margin: PDF_TABLE_MARGIN,
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 32;
  }
  applyPdfTemplate(doc, look);
  return doc;
}

export async function runExport(
  format: ExportFormat,
  tables: ExportTable[],
  filename: string,
  opts: { formatMoney: (n: number) => string; currencySymbol: string; heading?: string } & PdfLook,
) {
  tables = amountLast(tables);
  if (format === "csv") return exportCSV(tables, filename);
  if (format === "xlsx") return exportExcel(tables, filename, opts.currencySymbol);
  return exportPDF(tables, filename, opts.formatMoney, opts.heading, { period: opts.period });
}

export function downloadJSON(data: unknown, filename: string) {
  download(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }), filename);
}
