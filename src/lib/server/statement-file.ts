import "server-only";
import { HttpError } from "./http";
import { layoutPdf, readDelimited, readXlsx, type PdfPage, type PdfTextItem, type StatementTable } from "@/lib/statement-layout";
import type { Cell } from "@/lib/statement-parse";

/*
 * Reads a bank statement file for the mobile app, which can't run pdf.js or
 * ExcelJS on the phone. The same layout code as the website's in-browser reader
 * is used (lib/statement-layout.ts), so a file gives the same table on both.
 * The file is read in memory and never stored or logged; only the table goes back,
 * and the app turns it into entries on the phone (lib/statement-parse.ts).
 */

export const MAX_STATEMENT_BYTES = 4 * 1024 * 1024; // Vercel's request body limit is 4.5 MB

/** A locked PDF: the app asks for its password and tries again. */
const passwordError = (wrong: boolean) =>
  new HttpError(422, wrong ? "That password didn't open the PDF." : "This PDF is protected with a password.", { pdf: "password", wrong });

/** HTML pages saved as ".xls" by many net-banking sites: their table rows and cells. */
function readHtmlTable(html: string): StatementTable {
  const decode = (s: string) =>
    s
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&quot;/gi, '"')
      .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
      .replace(/\s+/g, " ")
      .trim();
  const table: Cell[][] = [];
  for (const tr of html.match(/<tr[\s\S]*?<\/tr>/gi) ?? []) {
    const cells = (tr.match(/<t[hd][\s\S]*?<\/t[hd]>/gi) ?? []).map(decode);
    if (cells.some(Boolean)) table.push(cells);
  }
  return { table, context: decode(html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")).slice(0, 2000) };
}

async function readPdfBytes(data: Uint8Array, password?: string): Promise<StatementTable> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({ data, password, disableFontFace: true, useSystemFonts: false });
  try {
    const doc = await task.promise.catch((e: unknown) => {
      if (e && typeof e === "object" && "name" in e && (e as { name: string }).name === "PasswordException") throw passwordError(!!password);
      throw new HttpError(400, "This PDF couldn't be opened. Try downloading the statement again.");
    });
    const pages: PdfPage[] = [];
    for (let p = 1; p <= Math.min(doc.numPages, 80); p++) {
      const content = await (await doc.getPage(p)).getTextContent();
      pages.push(content.items.flatMap((item): PdfTextItem[] => ("str" in item ? [item] : [])));
    }
    return layoutPdf(pages);
  } finally {
    void task.destroy();
  }
}

/** Same decisions as lib/statement-read.ts (the website), from the upload's bytes. */
export async function readStatementUpload(req: Request): Promise<StatementTable> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_STATEMENT_BYTES + 64_000) throw new HttpError(413, "This file is too large. Statements up to 4 MB can be read.");
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!file || typeof file === "string") throw new HttpError(400, "Choose a statement file.");
  if (file.size > MAX_STATEMENT_BYTES) throw new HttpError(413, "This file is too large. Statements up to 4 MB can be read.");
  const pw = form?.get("password");
  const password = typeof pw === "string" && pw ? pw.slice(0, 200) : undefined;
  const name = file.name.toLowerCase();
  const ext = name.split(".").pop() ?? "";
  const buf = await file.arrayBuffer();
  const head = new Uint8Array(buf.slice(0, 8));

  try {
    if (ext === "pdf" || file.type === "application/pdf" || (head[0] === 0x25 && head[1] === 0x50)) return await readPdfBytes(new Uint8Array(buf), password);
    if (file.type.startsWith("image/")) {
      throw new HttpError(400, "Photos of statements can't be read reliably. Please download the statement as a PDF, Excel or CSV from your net banking or bank app.");
    }
    if (head[0] === 0xd0 && head[1] === 0xcf) {
      throw new HttpError(400, "This is an old Excel (.xls) file, which can't be opened here. Open it and save it as .xlsx or CSV, or download the PDF statement instead.");
    }
    if (ext === "xlsx" || (head[0] === 0x50 && head[1] === 0x4b)) return await readXlsx(buf);
    const text = new TextDecoder().decode(buf);
    if (/^\s*</.test(text) && /<table/i.test(text)) return readHtmlTable(text);
    return readDelimited(text);
  } catch (e) {
    if (e instanceof HttpError) throw e;
    // The shared readers explain themselves ("scanned picture", "no transactions table"…).
    throw new HttpError(400, e instanceof Error && e.message ? e.message : "This file couldn't be read.");
  }
}
