import type * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { parseCsv } from "@/lib/data-file";
import type { Cell } from "@/lib/statement-parse";
import { api, ApiRequestError } from "~/lib/api";

/*
 * Statement file → table (rows of cells). CSV / text exports are read on the
 * phone; PDF, Excel and net-banking ".xls" (HTML) files are read by the server
 * (POST /api/statements/read), which returns the same { table, context } as the
 * website's in-browser reader. The server reads the file and keeps nothing.
 */

export interface StatementTable {
  table: Cell[][];
  context: string;
}

/** The PDF is locked: ask for its password and try again. */
export class PdfPasswordError extends Error {
  constructor(public wrong: boolean) {
    super(wrong ? "That password didn't open the PDF." : "This PDF is protected with a password.");
    this.name = "PdfPasswordError";
  }
}

export const MAX_LOCAL_BYTES = 25 * 1024 * 1024;
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
export const STATEMENT_TYPES = [
  "application/pdf",
  "text/csv",
  "text/comma-separated-values",
  "text/plain",
  "text/tab-separated-values",
  "text/html",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/octet-stream",
];

/** Same as the website's readDelimited (lib/statement-layout.ts). */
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

const isTextFile = (a: DocumentPicker.DocumentPickerAsset) => {
  const ext = a.name.toLowerCase().split(".").pop() ?? "";
  return ext === "csv" || ext === "txt" || ext === "tsv" || a.mimeType === "text/csv" || a.mimeType === "text/plain";
};

export async function readStatementAsset(asset: DocumentPicker.DocumentPickerAsset, password?: string): Promise<StatementTable> {
  const size = asset.size ?? 0;
  if (asset.mimeType?.startsWith("image/")) {
    throw new Error("Photos of statements can't be read reliably. Please download the statement as a PDF, Excel or CSV from your net banking or bank app.");
  }
  if (isTextFile(asset)) {
    if (size > MAX_LOCAL_BYTES) throw new Error("This file is larger than 25 MB.");
    const text = await new File(asset.uri).text();
    if (/^\s*</.test(text) && /<table/i.test(text)) return upload(asset, password);
    return readDelimited(text);
  }
  return upload(asset, password);
}

async function upload(asset: DocumentPicker.DocumentPickerAsset, password?: string): Promise<StatementTable> {
  if ((asset.size ?? 0) > MAX_UPLOAD_BYTES) throw new Error("This file is too large. Statements up to 4 MB can be read.");
  const form = new FormData();
  // React Native's FormData takes a { uri, name, type } file part.
  form.append("file", { uri: asset.uri, name: asset.name, type: asset.mimeType ?? "application/octet-stream" } as unknown as Blob);
  if (password) form.append("password", password);
  try {
    return await api<StatementTable>("/api/statements/read", { method: "POST", body: form, timeoutMs: 60_000 });
  } catch (e) {
    const details = e instanceof ApiRequestError ? (e.details as { pdf?: string; wrong?: boolean } | undefined) : undefined;
    if (details?.pdf === "password") throw new PdfPasswordError(!!details.wrong);
    throw e;
  }
}
