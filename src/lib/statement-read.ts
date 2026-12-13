"use client";

/*
 * Turns a bank statement file into a table (rows of cells), on this device:
 *  - CSV / TSV and Excel (.xlsx) from net banking: read directly;
 *  - ".xls" downloads are usually an HTML page or tab-separated text in disguise: read those too;
 *  - PDF statements: the text is placed into columns using the header row's positions.
 * Nothing is uploaded. lib/statement-parse.ts reads the table.
 */

import type { Cell } from "@/lib/statement-parse";
import { layoutPdf, readDelimited, readXlsx, type PdfPage, type PdfTextItem, type StatementTable } from "@/lib/statement-layout";

export type { StatementTable };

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


function readHtml(html: string): StatementTable {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const table: Cell[][] = [];
  doc.querySelectorAll("tr").forEach((tr) => {
    const cells = [...tr.querySelectorAll("th,td")].map((c) => (c.textContent ?? "").replace(/\s+/g, " ").trim());
    if (cells.some(Boolean)) table.push(cells);
  });
  return { table, context: (doc.body?.textContent ?? "").slice(0, 2000) };
}

/* ---------- PDF ---------- */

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
    const pages: PdfPage[] = [];
    for (let p = 1; p <= Math.min(doc.numPages, 80); p++) {
      const content = await (await doc.getPage(p)).getTextContent();
      pages.push(content.items.flatMap((item): PdfTextItem[] => ("str" in item ? [item] : [])));
    }
    const { table, context } = layoutPdf(pages);
    return { table, context };
  } finally {
    void task.destroy();
  }
}
