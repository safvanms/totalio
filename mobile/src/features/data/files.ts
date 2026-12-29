import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import * as Print from "expo-print";
import * as XLSX from "xlsx";
import type { ExportTable } from "@/lib/export";
import { amountLast } from "@/lib/export-order";
import { SITE } from "@/lib/site";
import { LOGO_LOCKUP_PNG } from "@/lib/logo-png";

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

/** Every PDF the app makes is A4 portrait, in points. */
export const A4 = { width: 595, height: 842 };

/** HTML → PDF (the phone's own print engine) → share sheet. */
export async function shareHtmlAsPdf(html: string, name: string, title = "Save or share", page: { width: number; height: number } = A4) {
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
/** The footer's left text on Business statements (Income & Expense). */
export const PDF_FOOTER_LEFT_BUSINESS = `${SITE.name} Business - Privacy by Design`;

/** Styles for pdfFooter(). */
export const PDF_FOOTER_CSS = `
  .pdf-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-family: -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif; }
  .pdf-foot > * { flex: 1; }
  .pdf-foot .l { color: #78788a; font-weight: 700; font-size: 7.5px; }
  .pdf-foot .m { display: flex; align-items: center; justify-content: center; }
  .pdf-foot .m img { height: 16px; width: auto; }
  .pdf-foot .r { text-align: right; color: #7c32f9; font-size: 8px; }
  .pdf-foot.fixed { position: fixed; left: 0; right: 0; bottom: 0; }
  .pdf-bar { background: #7c32f9; color: #fff; text-align: center; font-size: 6.5px; line-height: 11px; height: 11px; font-family: -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif; }
  .pdf-bar.fixed { position: fixed; left: 0; right: 0; bottom: 0; }`;

/**
 * The footer of every PDF the app makes, like the website's: `left` (small, grey, bold), the Totalio logo
 * and wordmark (an image, as the app shows it) in the middle, and the website (small, violet) on the right.
 * `fixed` repeats it at the bottom of every page of a long document.
 */
export function pdfFooter(left: string = PDF_FOOTER_LEFT, fixed = false) {
  return `<div class="pdf-foot${fixed ? " fixed" : ""}"><span class="l">${esc(left)}</span><span class="m"><img src="${LOGO_LOCKUP_PNG}" alt="${esc(SITE.name)}"/></span><span class="r">${esc(SITE.url.replace(/^https?:\/\//, ""))}</span></div>`;
}

/** The report footer: a violet bar across the bottom of the page with the website in white, centred. */
export function pdfBar(fixed = false) {
  return `<div class="pdf-bar${fixed ? " fixed" : ""}">${esc(SITE.url.replace(/^https?:\/\//, ""))}</div>`;
}

/** Styles for pdfFramed(): the frame table stays invisible whatever the page's own table styles. */
export const PDF_FRAME_CSS = `
  table.pdf-frame { width: 100%; border-collapse: collapse; margin: 0 !important; }
  table.pdf-frame > thead { display: table-header-group; }
  table.pdf-frame > thead > tr > th { padding: 0 !important; border: 0 !important; background: none !important; color: inherit; font-weight: inherit; text-align: left; }
  table.pdf-frame > tbody > tr > td, table.pdf-frame > tfoot > tr > td { padding: 0 !important; border: 0 !important; background: none !important; font-weight: inherit; }
  table.pdf-frame > tbody > tr, table.pdf-frame > tfoot > tr { page-break-inside: auto !important; break-inside: auto !important; }
  table.pdf-frame > tfoot .space { height: 40px; }
  .pdf-brand { display: flex; justify-content: space-between; align-items: center; border-bottom: 2.5px solid #7c32f9; padding-bottom: 8px; margin-bottom: 16px; }
  .pdf-brand img { height: 22px; width: auto; }
  .pdf-brand span { color: #80808c; font-size: 9px; }
  .pdf-brand.sm { border-bottom-width: 1.6px; padding-bottom: 7px; }
  .pdf-brand.sm img { height: 16px; }
  .pdf-brand.sm span { color: #9696a0; font-size: 7.5px; }
  /* Each report table after the first starts on a fresh page; a long one flows on to the next pages. */
  .pdf-table + .pdf-table { break-before: page; page-break-before: always; }
  .pdf-table tr { break-inside: avoid; page-break-inside: avoid; }`;

/**
 * The letterhead at the top of a PDF: the Totalio logo and wordmark, and on the right `period` (reports) or
 * today's date. Reports get the small look; `business` (Income & Expense) the larger one. Needs PDF_FRAME_CSS.
 */
export function pdfBrand(period?: string, business = false) {
  const right = period ? period.replace(/[–—−]/g, "-") : new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  return `<div class="pdf-brand${business ? "" : " sm"}"><img src="${LOGO_LOCKUP_PNG}" alt="${esc(SITE.name)}"/><span>${esc(right)}</span></div>`;
}

/**
 * A flowing document with the letterhead and footer on every page, like the website's PDFs: `head` (pdfBrand)
 * sits in the frame's table header, which the print engine repeats at the top of each page; the table footer
 * repeats to keep the bottom clear, and the footer itself is pinned there. Reports get the violet bar;
 * `business` (Income & Expense) the tax invoice's footer. Needs PDF_FOOTER_CSS and PDF_FRAME_CSS.
 */
export function pdfFramed(body: string, business = false, head = "") {
  const thead = head ? `<thead><tr><th>${head}</th></tr></thead>` : "";
  return `<table class="pdf-frame">${thead}<tbody><tr><td>${body}</td></tr></tbody><tfoot><tr><td><div class="space"></div></td></tr></tfoot></table>${business ? pdfFooter(PDF_FOOTER_LEFT_BUSINESS, true) : pdfBar(true)}`;
}

/** Page frame shared by every PDF the app makes (Totalio letterhead, like the website's PDFs). */
export function pdfPage(heading: string, body: string, period?: string) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><style>
  @page { margin: 28px 32px 18px; }
  body { font-family: -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif; color: #111118; font-size: 11px; }
  ${PDF_FOOTER_CSS}
  ${PDF_FRAME_CSS}
  h1 { font-size: 18px; margin: 0 0 4px; }
  h2 { font-size: 13px; margin: 18px 0 4px; }
  .sub { color: #6e6e78; margin: 0 0 6px; }
  table { width: 100%; border-collapse: collapse; margin-top: 6px; }
  th { background: #7c32f9; color: #fff; text-align: left; padding: 6px 8px; font-weight: 600; }
  td { padding: 5px 8px; border-bottom: 1px solid #e6e6ec; vertical-align: top; }
  tr:nth-child(even) td { background: #f7f7fb; }
  tfoot td { background: #f3ecfe !important; font-weight: 700; }
  .num { text-align: right; white-space: nowrap; }
  .muted { color: #6e6e78; }
  </style></head><body>
  ${pdfFramed(`<h1>${esc(heading)}</h1>${body}`, false, pdfBrand(period))}</body></html>`;
}

/** The website's exportPDF tables (lib/export.ts) as HTML. */
export function tablesToHtml(tables: ExportTable[], money: (n: number) => string) {
  return amountLast(tables)
    .map((t) => {
      const head = t.columns.map((c) => `<th class="${c.money || c.numeric ? "num" : ""}">${esc(c.header)}</th>`).join("");
      const cell = (r: Record<string, unknown>, c: ExportTable["columns"][number]) => {
        const v = r[c.key];
        const txt = c.money && typeof v === "number" ? money(v) : v ?? "";
        return `<td class="${c.money || c.numeric ? "num" : ""}">${esc(txt)}</td>`;
      };
      const rows = t.rows.map((r) => `<tr>${t.columns.map((c) => cell(r as Record<string, unknown>, c)).join("")}</tr>`).join("");
      const foot = t.footer ? `<tfoot><tr>${t.columns.map((c) => cell(t.footer as Record<string, unknown>, c)).join("")}</tr></tfoot>` : "";
      return `<section class="pdf-table"><h2>${esc(t.title)}</h2>${t.subtitle ? `<p class="sub">${esc(t.subtitle)}</p>` : ""}<table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody>${foot}</table></section>`;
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
