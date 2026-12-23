import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import * as Print from "expo-print";
import * as XLSX from "xlsx";
import type { ExportTable } from "@/lib/export";
import { SITE } from "@/lib/site";
import { LOGO_PNG } from "@/lib/logo-png";

/*
 * Files on the phone: where the website downloads a file, the app writes it to
 * the cache and opens the share sheet (Save to Files, Drive, WhatsApp, email…).
 */

export const MIME = {
  csv: { mimeType: "text/csv", UTI: "public.comma-separated-values-text" },
  json: { mimeType: "application/json", UTI: "public.json" },
  xlsx: { mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", UTI: "org.openxmlformats.spreadsheetml.sheet" },
  pdf: { mimeType: "application/pdf", UTI: "com.adobe.pdf" },
} as const;
export type FileKind = keyof typeof MIME;

const safeName = (name: string) => name.replace(/[^\w.-]+/g, "-").slice(0, 80) || "totalio";

async function share(file: File, kind: FileKind, title: string) {
  if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing isn't available on this device.");
  await Sharing.shareAsync(file.uri, { ...MIME[kind], dialogTitle: title });
}

/** Writes text or bytes to `<name>.<kind>` and opens the share sheet. */
export async function saveAndShare(name: string, kind: FileKind, content: string | Uint8Array, title = "Save or share") {
  const file = new File(Paths.cache, `${safeName(name)}.${kind}`);
  if (file.exists) file.delete();
  file.create();
  await file.write(content);
  await share(file, kind, title);
}

/** HTML → PDF (the phone's own print engine) → share sheet. */
export async function shareHtmlAsPdf(html: string, name: string, title = "Save or share", page?: { width: number; height: number }) {
  const { uri } = await Print.printToFileAsync({ html, base64: false, ...page });
  const printed = new File(uri);
  const file = new File(Paths.cache, `${safeName(name)}.pdf`);
  if (file.exists) file.delete();
  await printed.copy(file);
  printed.delete();
  await share(file, "pdf", title);
}

export const esc = (s: unknown) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** The footer's left text on PDFs for everyone; Business-only PDFs (tax invoices) pass their own. */
export const PDF_FOOTER_LEFT = `${SITE.name} - Privacy by Design`;

/** Styles for pdfFooter(). */
export const PDF_FOOTER_CSS = `
  .pdf-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-family: -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif; }
  .pdf-foot > * { flex: 1; }
  .pdf-foot .l { color: #78788a; font-weight: 700; font-size: 7.5px; }
  .pdf-foot .m { display: flex; align-items: center; justify-content: center; gap: 5px; font-weight: 700; font-size: 12.5px; color: #111118; letter-spacing: -0.01em; }
  .pdf-foot .m img { width: 16px; height: 16px; border-radius: 4px; }
  .pdf-foot .m i { font-style: normal; color: #7c32f9; }
  .pdf-foot .r { text-align: right; color: #7c32f9; font-size: 8px; }
  .pdf-foot.fixed { position: fixed; left: 0; right: 0; bottom: 0; }`;

/**
 * The footer of every PDF the app makes, like the website's: `left` (small, grey, bold), the Totalio logo
 * with "Total" + violet "io" in the middle, and the website (small, violet) on the right.
 * `fixed` repeats it at the bottom of every page of a long document.
 */
export function pdfFooter(left: string = PDF_FOOTER_LEFT, fixed = false) {
  const name = SITE.name;
  const split = /io$/i.test(name) ? name.length - 2 : name.length;
  return `<div class="pdf-foot${fixed ? " fixed" : ""}"><span class="l">${esc(left)}</span><span class="m"><img src="${LOGO_PNG}"/><span>${esc(name.slice(0, split))}<i>${esc(name.slice(split))}</i></span></span><span class="r">${esc(SITE.url.replace(/^https?:\/\//, ""))}</span></div>`;
}

/** Styles for pdfFramed(): the frame table stays invisible whatever the page's own table styles. */
export const PDF_FRAME_CSS = `
  table.pdf-frame { width: 100%; border-collapse: collapse; margin: 0 !important; }
  table.pdf-frame > tbody > tr > td, table.pdf-frame > tfoot > tr > td { padding: 0 !important; border: 0 !important; background: none !important; font-weight: inherit; }
  table.pdf-frame > tbody > tr, table.pdf-frame > tfoot > tr { page-break-inside: auto !important; break-inside: auto !important; }
  table.pdf-frame > tfoot .space { height: 40px; }`;

/**
 * A flowing document with the footer on every page: the frame's table footer repeats on each printed page
 * to keep the bottom clear, and the footer itself is pinned there. Needs PDF_FOOTER_CSS and PDF_FRAME_CSS.
 */
export function pdfFramed(body: string, left: string = PDF_FOOTER_LEFT) {
  return `<table class="pdf-frame"><tbody><tr><td>${body}</td></tr></tbody><tfoot><tr><td><div class="space"></div></td></tr></tfoot></table>${pdfFooter(left, true)}`;
}

/** Page frame shared by every PDF the app makes (Totalio letterhead, like the website's PDFs). */
export function pdfPage(heading: string, body: string) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><style>
  @page { margin: 28px 32px 18px; }
  body { font-family: -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif; color: #111118; font-size: 11px; }
  ${PDF_FOOTER_CSS}
  ${PDF_FRAME_CSS}
  .brand { display:flex; justify-content:space-between; align-items:center; border-bottom: 3px solid #4f46e5; padding-bottom: 8px; margin-bottom: 16px; }
  .brand b { font-size: 16px; color: #4f46e5; letter-spacing: -0.02em; }
  .brand span { color: #6e6e78; font-size: 10px; }
  h1 { font-size: 18px; margin: 0 0 4px; }
  h2 { font-size: 13px; margin: 18px 0 4px; }
  .sub { color: #6e6e78; margin: 0 0 6px; }
  table { width: 100%; border-collapse: collapse; margin-top: 6px; }
  th { background: #4f46e5; color: #fff; text-align: left; padding: 6px 8px; font-weight: 600; }
  td { padding: 5px 8px; border-bottom: 1px solid #e6e6ec; vertical-align: top; }
  tr:nth-child(even) td { background: #f7f7fb; }
  tfoot td { background: #f3ecfe !important; font-weight: 700; }
  .num { text-align: right; white-space: nowrap; }
  .muted { color: #6e6e78; }
  </style></head><body>
  <div class="brand"><b>${esc(SITE.name)}</b><span>${esc(SITE.url.replace(/^https?:\/\//, ""))} · ${esc(new Date().toLocaleString("en-GB"))}</span></div>
  ${pdfFramed(`<h1>${esc(heading)}</h1>${body}`)}</body></html>`;
}

/** The website's exportPDF tables (lib/export.ts) as HTML. */
export function tablesToHtml(tables: ExportTable[], money: (n: number) => string) {
  return tables
    .map((t) => {
      const head = t.columns.map((c) => `<th class="${c.money || c.numeric ? "num" : ""}">${esc(c.header)}</th>`).join("");
      const cell = (r: Record<string, unknown>, c: ExportTable["columns"][number]) => {
        const v = r[c.key];
        const txt = c.money && typeof v === "number" ? money(v) : v ?? "";
        return `<td class="${c.money || c.numeric ? "num" : ""}">${esc(txt)}</td>`;
      };
      const rows = t.rows.map((r) => `<tr>${t.columns.map((c) => cell(r as Record<string, unknown>, c)).join("")}</tr>`).join("");
      const foot = t.footer ? `<tfoot><tr>${t.columns.map((c) => cell(t.footer as Record<string, unknown>, c)).join("")}</tr></tfoot>` : "";
      return `<h2>${esc(t.title)}</h2>${t.subtitle ? `<p class="sub">${esc(t.subtitle)}</p>` : ""}<table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody>${foot}</table>`;
    })
    .join("");
}

/** A workbook (SheetJS) as bytes. */
export function workbookBytes(sheets: { name: string; rows: unknown[][] }[]): Uint8Array {
  const wb = XLSX.utils.book_new();
  for (const s of sheets) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(s.rows), s.name.slice(0, 31));
  return new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer);
}

/** Every sheet of a workbook as rows of cells (dates as Date objects). */
export function readWorkbook(bytes: Uint8Array): { name: string; rows: (string | number | boolean | Date | null)[][] }[] {
  const wb = XLSX.read(bytes, { type: "array", cellDates: true });
  return wb.SheetNames.map((name) => ({
    name,
    rows: (XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: null, blankrows: false }) as (string | number | boolean | Date | null)[][]).filter((r) =>
      r.some((c) => c !== null && c !== ""),
    ),
  }));
}
