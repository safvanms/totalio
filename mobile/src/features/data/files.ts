import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import * as Print from "expo-print";
import * as XLSX from "xlsx";
import type { ExportTable } from "@/lib/export";
import { amountLast } from "@/lib/export-order";
import { SITE } from "@/lib/site";
import { LOGO_LOCKUP_PNG } from "@/lib/logo-png";
import { reportDocument, singlePageDocument } from "./report-pages";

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

/*
 * The templates are drawn on a 595 × 842 page (A4 in points), but neither print engine lays a page
 * out at that size: Android (Chromium) makes an A4 page 793 CSS px wide (96 px to the inch), and iOS
 * (WebKit) lays it out at least 25% wider than the paper (~744 px) and shrinks it to fit. So the PDF
 * came out at ~75-80% of the page, with the footer well above the bottom. Every page is zoomed from
 * 595 to 793 px and the body given that fixed width: Android's page is exactly that wide, and WebKit
 * lays a page out as wide as its content (up to 2×), so both then fill the whole sheet.
 */
const PRINT_WIDTH = 793;
const FIT_A4_CSS = `<style>html { zoom: ${PRINT_WIDTH / A4.width}; } body { width: ${A4.width}px; }</style>`;

/** The HTML, zoomed to fill an A4 sheet on both print engines. */
export function fitA4(html: string) {
  return html.includes("</head>") ? html.replace("</head>", `${FIT_A4_CSS}</head>`) : FIT_A4_CSS + html;
}

/** HTML → an A4 PDF (the phone's own print engine), filling the page; returns the printed file's URI. */
export async function printA4(html: string, page: { width: number; height: number } = A4) {
  const { uri } = await Print.printToFileAsync({ html: page.width === A4.width && page.height === A4.height ? fitA4(html) : html, base64: false, ...page });
  return uri;
}

/** HTML → PDF (the phone's own print engine) → share sheet. */
export async function shareHtmlAsPdf(html: string, name: string, title = "Save or share", page: { width: number; height: number } = A4) {
  const uri = await printA4(html, page);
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
  .pdf-foot .m { display: flex; align-items: center; justify-content: center; }
  .pdf-foot .m img { height: 16px; width: auto; }
  .pdf-foot .r { text-align: right; color: #7c32f9; font-size: 8px; }
  .pdf-foot.fixed { position: fixed; left: 0; right: 0; bottom: 0; }`;

/**
 * The footer of every PDF the app makes, like the website's: `left` (small, grey, bold), the Totalio logo
 * and wordmark (an image, as the app shows it) in the middle, and the website (small, violet) on the right.
 * `fixed` repeats it at the bottom of every page of a long document.
 */
export function pdfFooter(left: string = PDF_FOOTER_LEFT, fixed = false) {
  return `<div class="pdf-foot${fixed ? " fixed" : ""}"><span class="l">${esc(left)}</span><span class="m"><img src="${LOGO_LOCKUP_PNG}" alt="${esc(SITE.name)}"/></span><span class="r">${esc(SITE.url.replace(/^https?:\/\//, ""))}</span></div>`;
}

/** Generic styles for a one-page document's free HTML (the payment receipt). */
const DOC_CSS = `
  h2 { font-size: 13px; margin: 18px 0 4px; }
  .sub { color: #6e6e78; margin: 0 0 6px; }
  .doc table { width: 100%; border-collapse: collapse; margin-top: 6px; }
  .doc th { background: #7c32f9; color: #fff; text-align: left; padding: 6px 8px; font-weight: 600; }
  .doc td { padding: 5px 8px; border-bottom: 1px solid #e6e6ec; vertical-align: top; }
  .doc tfoot td { background: #f3ecfe; font-weight: 700; }
  .num { text-align: right; white-space: nowrap; }
  .muted { color: #6e6e78; }`;

/** A one-page document in the report template (logo, date, violet rule and footer bar). */
export function pdfPage(heading: string, body: string, period?: string) {
  return singlePageDocument(heading, body, { period, css: DOC_CSS });
}

/** Report tables as a paged PDF document in the report template (see report-pages.ts). */
export function reportPdfHtml(tables: ExportTable[], heading: string, money: (n: number) => string, period?: string) {
  return reportDocument(amountLast(tables), { heading, period, money });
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
