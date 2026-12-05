"use client";

/*
 * Turns a bank statement file into a table (rows of cells), on this device:
 *  - CSV / TSV and Excel (.xlsx) from net banking: read directly;
 *  - ".xls" downloads are usually an HTML page or tab-separated text in disguise: read those too;
 *  - PDF statements: the text is placed into columns using the header row's positions.
 * Nothing is uploaded. lib/statement-parse.ts reads the table.
 */

import { parseCsv } from "@/lib/data-file";
import type { Cell } from "@/lib/statement-parse";
import { joinWrappedRows, readHeader } from "@/lib/statement-parse";

export interface StatementTable {
  table: Cell[][];
  /** Text from the top of the statement (bank name, account holder…) */
  context: string;
}

/** The PDF is locked: ask for its password and try again. */
export class PdfPasswordError extends Error {
  constructor(public wrong: boolean) {
    super(wrong ? "That password didn't open the PDF." : "This PDF is protected with a password.");
    this.name = "PdfPasswordError";
  }
}

export const STATEMENT_ACCEPT = ".pdf,.csv,.txt,.xls,.xlsx,application/pdf,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export async function readStatementFile(file: File, password?: string): Promise<StatementTable> {
  const ext = file.name.toLowerCase().split(".").pop() ?? "";
  if (ext === "pdf" || file.type === "application/pdf") return readPdf(file, password);
  if (ext === "xlsx") return readXlsx(await file.arrayBuffer());
  if (file.type.startsWith("image/")) throw new Error("Photos of statements can't be read reliably. Please download the statement as a PDF, Excel or CSV from your net banking or bank app.");
  const buf = await file.arrayBuffer();
  const head = new Uint8Array(buf.slice(0, 8));
  if (head[0] === 0xd0 && head[1] === 0xcf) {
    throw new Error("This is an old Excel (.xls) file, which can't be opened here. Open it and save it as .xlsx or CSV, or download the PDF statement instead.");
  }
  if (head[0] === 0x50 && head[1] === 0x4b) return readXlsx(buf); // an .xlsx with another name
  const text = new TextDecoder().decode(buf);
  if (/^\s*</.test(text) && /<table/i.test(text)) return readHtml(text);
  return readDelimited(text);
}

/* ---------- text tables ---------- */

function readDelimited(text: string): StatementTable {
  const firstLines = text.split(/\r?\n/).slice(0, 30).join("\n");
  const tabs = (firstLines.match(/\t/g) ?? []).length;
  const commas = (firstLines.match(/,/g) ?? []).length;
  const table: Cell[][] =
    tabs > commas / 2
      ? text
          .split(/\r?\n/)
          .map((l) => l.split("\t").map((c) => c.replace(/^"|"$/g, "").trim()))
          .filter((r) => r.some(Boolean))
      : parseCsv(text);
  return { table, context: text.slice(0, 2000) };
}

function readHtml(html: string): StatementTable {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const table: Cell[][] = [];
  doc.querySelectorAll("tr").forEach((tr) => {
    const cells = [...tr.querySelectorAll("th,td")].map((c) => (c.textContent ?? "").replace(/\s+/g, " ").trim());
    if (cells.some(Boolean)) table.push(cells);
  });
  return { table, context: (doc.body?.textContent ?? "").slice(0, 2000) };
}

function cellValue(v: unknown): Cell {
  if (v === null || v === undefined) return null;
  if (v instanceof Date || typeof v === "string" || typeof v === "number" || typeof v === "boolean") return v;
  const o = v as { text?: string; result?: unknown; richText?: { text: string }[] };
  if (o.richText) return o.richText.map((t) => t.text).join("");
  if (o.result !== undefined) return cellValue(o.result);
  if (o.text !== undefined) return o.text;
  return String(v);
}

async function readXlsx(data: ArrayBuffer): Promise<StatementTable> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(data);
  let fallback: StatementTable | null = null;
  for (const ws of wb.worksheets) {
    const table: Cell[][] = [];
    ws.eachRow({ includeEmpty: false }, (row) => table.push((row.values as unknown[]).slice(1).map(cellValue)));
    const context = table.slice(0, 15).map((r) => r.map((c) => String(c ?? "")).join(" ")).join(" ");
    if (table.some((r) => readHeader(r))) return { table, context };
    fallback ??= { table, context };
  }
  if (!fallback) throw new Error("The workbook is empty.");
  return fallback;
}

/* ---------- PDF ---------- */

interface Piece {
  x0: number;
  x1: number;
  y: number;
  s: string;
  h: number;
}

/** Pieces on one line, joined into cells where the gap between them is small. */
function toCells(line: Piece[]): Piece[] {
  const sorted = [...line].sort((a, b) => a.x0 - b.x0);
  const cells: Piece[] = [];
  for (const p of sorted) {
    const last = cells[cells.length - 1];
    if (last && p.x0 - last.x1 < Math.max(3, p.h * 0.8)) {
      last.s = `${last.s}${p.x0 - last.x1 > p.h * 0.15 ? " " : ""}${p.s}`; // small gaps are letter spacing, not a space
      last.x1 = Math.max(last.x1, p.x1);
    } else cells.push({ ...p });
  }
  return cells;
}

/** Lines of a page, top to bottom (pieces within ~a third of a line height share a line). */
function toLines(pieces: Piece[]): Piece[][] {
  const sorted = [...pieces].sort((a, b) => b.y - a.y || a.x0 - b.x0);
  const lines: Piece[][] = [];
  for (const p of sorted) {
    const line = lines[lines.length - 1];
    if (line && Math.abs(line[0].y - p.y) <= Math.max(2, p.h * 0.4)) line.push(p);
    else lines.push([p]);
  }
  return lines;
}

/** Header labels can sit on two lines ("Withdrawal" / "Amount"): join a line with the next one by position. */
function mergeLines(a: Piece[], b: Piece[]): Piece[] {
  const cells = toCells(a).map((c) => ({ ...c }));
  for (const p of toCells(b)) {
    const hit = cells.find((c) => p.x0 < c.x1 + 2 && p.x1 > c.x0 - 2);
    if (hit) {
      hit.s = `${hit.s} ${p.s}`;
      hit.x0 = Math.min(hit.x0, p.x0);
      hit.x1 = Math.max(hit.x1, p.x1);
    } else cells.push({ ...p });
  }
  return cells.sort((x, y) => x.x0 - y.x0);
}

/** Put a cell under the header column it overlaps, or the nearest one. */
function columnOf(c: Piece, header: Piece[]): number {
  let best = 0;
  let bestGap = Infinity;
  const mid = (c.x0 + c.x1) / 2;
  header.forEach((h, i) => {
    const gap = Math.max(0, h.x0 - c.x1, c.x0 - h.x1);
    const tie = Math.abs((h.x0 + h.x1) / 2 - mid) / 1000;
    if (gap + tie < bestGap) {
      bestGap = gap + tie;
      best = i;
    }
  });
  return best;
}

async function readPdf(file: File, password?: string): Promise<StatementTable> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/ocr/pdf.worker.min.mjs";
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), password });
  try {
    const doc = await task.promise.catch((e: unknown) => {
      if (e && typeof e === "object" && "name" in e && (e as { name: string }).name === "PasswordException") {
        throw new PdfPasswordError(!!password);
      }
      throw e;
    });
    const pages = Math.min(doc.numPages, 80);
    const table: Cell[][] = [];
    let header: Piece[] | null = null;
    // Rows from every page together: a transaction can start at the bottom of one page and end on the next.
    const rows: string[][] = [];
    let context = "";
    let letters = 0;
    for (let p = 1; p <= pages; p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      const pieces: Piece[] = [];
      for (const item of content.items) {
        if (!("str" in item) || !item.str.trim()) continue;
        const h = Math.abs(item.transform[3]) || Math.abs(item.transform[0]) || 8;
        pieces.push({ x0: item.transform[4], x1: item.transform[4] + item.width, y: item.transform[5], s: item.str.trim(), h });
        letters += (item.str.match(/\p{L}/gu) ?? []).length;
      }
      const lines = toLines(pieces);
      if (p === 1) context = lines.slice(0, 25).map((l) => toCells(l).map((c) => c.s).join(" ")).join("\n");
      for (let i = 0; i < lines.length; i++) {
        const cells = toCells(lines[i]);
        // A header line (on every page, or only the first): take its column positions.
        const single = readHeader(cells.map((c) => c.s)) ? cells : null;
        const double = !single && lines[i + 1] ? mergeLines(lines[i], lines[i + 1]) : null;
        const found = single ?? (double && readHeader(double.map((c) => c.s)) ? double : null);
        if (found) {
          if (!header) table.push(found.map((c) => c.s));
          header = found;
          if (found === double) i++;
          // The rest of a two-line header ("Value" / "Date"): words only, each under a header cell.
          else if (lines[i + 1] && !/d/.test(lines[i + 1].map((p) => p.s).join("")) && toCells(lines[i + 1]).every((c) => found.some((h) => c.x0 < h.x1 + 2 && c.x1 > h.x0 - 2))) i++;
          continue;
        }
        if (!header) continue;
        const row: string[] = header.map(() => "");
        for (const c of cells) {
          const k = columnOf(c, header);
          row[k] = row[k] ? `${row[k]} ${c.s}` : c.s;
        }
        rows.push(row);
      }
    }
    if (table.length) table.push(...joinWrappedRows(table[0], rows));
    if (letters < 30) throw new Error("This PDF is a scanned picture, so its text can't be read. Download the statement from net banking as a PDF, Excel or CSV instead.");
    if (!table.length) throw new Error("We couldn't find the transactions table in this PDF. Try the Excel or CSV download from your net banking.");
    return { table, context };
  } finally {
    void task.destroy();
  }
}
