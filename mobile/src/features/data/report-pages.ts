import type { ExportColumn, ExportTable } from "@/lib/export";
import { SITE } from "@/lib/site";
import { LOGO_LOCKUP_PNG } from "@/lib/logo-png";

/*
 * Report PDFs on the phone (reports, Income & Expense, expense exports, data exports), laid out
 * page by page here instead of left to the print engine. iOS ignores a repeating table header
 * and fixed footers when printing, so the letterhead showed on page 1 only and the footer once
 * at the very end. Each page is now a fixed A4 box (595 × 842, as the tax invoice uses) with
 * the report template on it: the logo and wordmark at the top left, the period at the top right,
 * a violet rule, and a violet bar with the website along the bottom. Tables flow on from one
 * section to the next and continue on the next page with their column headings repeated.
 *
 * Rows are measured from their text (word by word, with typical glyph widths, at most 3 lines), and
 * each row's text is clamped in CSS to the lines it was measured for, so a page can never overflow: at
 * worst a very long note ends in "…".
 */

export const PAGE = { width: 595, height: 841 }; // 1px short of A4, so rounding never adds a blank page
const SIDE = 36;
const CONTENT_TOP = 74;
const CONTENT_BOTTOM = 776;
const CONTENT_H = CONTENT_BOTTOM - CONTENT_TOP;
const CONTENT_W = PAGE.width - SIDE * 2;
const BRAND = "#7c32f9";

const TITLE_H = 58;
const SECTION_GAP = 20;
const SECTION_TITLE_H = 18;
const SECTION_SUB_H = 13;
const SECTION_AFTER = 7;
const CELL_PAD_Y = 10; // 5px above and below
const CELL_PAD_X = 16; // 8px each side
const MAX_LINES = 3;
const FOOT_ROW_H = 24;
const ROW_BORDER = 1;

export const esc = (s: unknown) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

type Sizes = { font: number; line: number; head: number };
const sizesFor = (cols: number): Sizes => (cols > 6 ? { font: 7.8, line: 10.5, head: 7.4 } : { font: 9, line: 12, head: 8 });

/** Rough width of text in ems (the system UI fonts: capitals and digits wider, spaces narrow). */
function ems(text: string) {
  let w = 0;
  for (const ch of text) w += ch === " " ? 0.28 : /[A-Z₹%@#&MW]/.test(ch) ? 0.68 : /[0-9]/.test(ch) ? 0.57 : /[iljtf.,:;'|!()]/.test(ch) ? 0.3 : 0.53;
  return w;
}
/** Lines a cell needs, wrapping word by word like the browser (a word longer than the line breaks). */
function linesFor(text: string, width: number, font: number, max = MAX_LINES) {
  if (!text) return 1;
  const room = ((width - CELL_PAD_X) / font) * 0.94; // in ems, with a little slack for wider fonts
  let lines = 1;
  let used = 0;
  for (const word of text.split(/\s+/)) {
    const w = ems(word);
    const gap = used > 0 ? 0.28 : 0;
    if (used + gap + w <= room) used += gap + w;
    else if (w <= room) {
      lines++;
      used = w;
    } else {
      // A long unbroken word fills whole lines.
      const total = used + gap + w;
      lines += Math.floor(total / room);
      used = total % room;
    }
    if (lines >= max) return max;
  }
  return lines;
}

/** Below this a column's text is kept on one line (dates, names, amounts); longer text may wrap. */
const SHORT_COL = 120;

/**
 * Column widths from their content: every column first gets what its short values need on one line
 * (or its longest word, for long text), and the room left goes to the columns with long text.
 */
export function columnWidths(t: ExportTable, cell: (c: ExportColumn, v: unknown) => string, font = sizesFor(t.columns.length)): number[] {
  const sample = t.rows.slice(0, 300);
  const cols = t.columns.map((c) => {
    const texts = sample.map((r) => cell(c, r[c.key]));
    if (t.footer) texts.push(cell(c, t.footer[c.key]));
    const head = ems(c.header.toUpperCase()) * font.head * 1.08 + CELL_PAD_X; // capitals with letter spacing
    const headWord = Math.max(0, ...c.header.toUpperCase().split(/\s+/).map((w) => ems(w))) * font.head * 1.08 + CELL_PAD_X;
    // A margin on top of the estimate: the phone's font can be a little wider than measured.
    const natural = Math.max(head, ...texts.map((x) => Math.min(ems(x), 80) * font.font * 1.12 + CELL_PAD_X + 4));
    const word = Math.max(headWord, ...texts.map((x) => Math.max(0, ...x.split(/\s+/).map((w) => ems(w))) * font.font + CELL_PAD_X));
    // Numbers and short text stay on one line; long text can wrap down to its longest word.
    const min = c.money || c.numeric || natural <= SHORT_COL ? natural : Math.min(Math.max(word, 70), natural);
    return { natural, min };
  });
  const total = cols.reduce((a2, c) => a2 + c.natural, 0);
  // Everything fits on one line: share the spare room in proportion.
  if (total <= CONTENT_W) return cols.map((c) => (c.natural * CONTENT_W) / total);
  const mins = cols.reduce((a2, c) => a2 + c.min, 0);
  // Too many columns even at their minimum: scale down (cells clamp).
  if (mins >= CONTENT_W) return cols.map((c) => (c.min * CONTENT_W) / mins);
  // The rest goes to the columns that wrap, by how much more they would like.
  const want = cols.reduce((a2, c) => a2 + (c.natural - c.min), 0) || 1;
  const spare = CONTENT_W - mins;
  return cols.map((c) => c.min + (spare * (c.natural - c.min)) / want);
}

export interface ReportPagesOptions {
  heading: string;
  /** Top right of every page, e.g. "01 Dec 2026 - 31 Dec 2026". Defaults to today's date. */
  period?: string;
  money: (n: number) => string;
  generatedAt?: Date;
}

/** The report as fixed A4 pages of HTML (one string per page). */
export function reportPages(tables: ExportTable[], o: ReportPagesOptions): string[] {
  const pages: string[][] = [[]];
  let y = 0;
  const put = (html: string, h: number) => {
    pages[pages.length - 1].push(html);
    y += h;
  };
  const newPage = () => {
    pages.push([]);
    y = 0;
  };
  const room = () => CONTENT_H - y;

  const generated = (o.generatedAt ?? new Date()).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  put(`<div class="title"><h1>${esc(o.heading)}</h1><p>Generated ${esc(generated)}</p></div>`, TITLE_H);

  const cellText = (c: ExportColumn, v: unknown) => (v === null || v === undefined ? "" : c.money && typeof v === "number" ? o.money(v) : String(v));

  for (const t of tables) {
    const sz = sizesFor(t.columns.length);
    const widths = columnWidths(t, cellText, sz);
    const align = (c: ExportColumn) => (c.money || c.numeric ? "r" : "");
    const colgroup = `<colgroup>${widths.map((w) => `<col style="width:${w.toFixed(1)}px"/>`).join("")}</colgroup>`;
    const headLines = Math.max(...t.columns.map((c, i) => linesFor(c.header.toUpperCase(), widths[i] - 4, sz.head, 2)));
    const headH = CELL_PAD_Y + headLines * (sz.line - 1);
    const thead = `<thead><tr>${t.columns.map((c) => `<th class="${align(c)}"><div class="c" style="-webkit-line-clamp:2;max-height:${2 * (sz.line - 1)}px">${esc(c.header)}</div></th>`).join("")}</tr></thead>`;
    const rowOf = (r: Record<string, unknown>, cls = "") => {
      const texts = t.columns.map((c) => cellText(c, r[c.key]));
      const lines = Math.max(1, ...t.columns.map((c, i) => (c.money || c.numeric ? 1 : linesFor(texts[i], widths[i], sz.font))));
      // Clamped to the lines measured, so the row is never taller than planned.
      const clamp = `-webkit-line-clamp:${lines};max-height:${lines * sz.line}px`;
      const tds = t.columns.map((c, i) => `<td class="${align(c)}"><div class="c" style="${clamp}">${esc(texts[i])}</div></td>`).join("");
      return { html: `<tr${cls ? ` class="${cls}"` : ""}>${tds}</tr>`, h: CELL_PAD_Y + lines * sz.line + ROW_BORDER };
    };
    const rows = t.rows.length ? t.rows.map((r) => rowOf(r)) : [{ html: `<tr><td colspan="${t.columns.length}" class="empty">Nothing in this period</td></tr>`, h: CELL_PAD_Y + sz.line + ROW_BORDER }];
    const foot = t.footer ? { html: rowOf(t.footer, "total").html, h: FOOT_ROW_H } : null;

    const titleH = (cont: boolean) => SECTION_TITLE_H + (t.subtitle && !cont ? SECTION_SUB_H : 0) + SECTION_AFTER;
    const titleHtml = (cont: boolean) =>
      `<div class="sec"><h2>${esc(t.title)}${cont ? ' <span class="cont">continued</span>' : ""}</h2>${t.subtitle && !cont ? `<p>${esc(t.subtitle)}</p>` : ""}</div>`;

    // Start the section here only if its heading, column headings and a few rows fit.
    const firstRows = rows.slice(0, 3).reduce((a, r) => a + r.h, 0);
    const gap = y > 0 ? SECTION_GAP : 0;
    if (y > 0 && gap + titleH(false) + headH + firstRows + (rows.length <= 3 && foot ? foot.h : 0) > room()) newPage();

    let body: string[] = [];
    let cont = false;
    const open = () => {
      const g = y > 0 ? SECTION_GAP : 0;
      if (g) put(`<div style="height:${g}px"></div>`, g);
      put(titleHtml(cont), titleH(cont));
      y += headH;
      body = [];
    };
    const close = () => put(`<table class="t" style="font-size:${sz.font}px;line-height:${sz.line}px">${colgroup}${thead}<tbody>${body.join("")}</tbody></table>`, 0);

    open();
    rows.forEach((r, i) => {
      // The totals row stays with the last row.
      const need = r.h + (i === rows.length - 1 && foot ? foot.h : 0);
      if (need > room() && body.length) {
        close();
        newPage();
        cont = true;
        open();
      }
      body.push(r.html);
      y += r.h;
    });
    if (foot) {
      body.push(foot.html);
      y += foot.h;
    }
    close();
  }

  const right = esc(o.period ? o.period.replace(/[–—−]/g, "-") : new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }));
  const site = esc(SITE.url.replace(/^https?:\/\//, ""));
  return pages.map(
    (content, i) => `<section class="page">
  <header><img src="${LOGO_LOCKUP_PNG}" alt="${esc(SITE.name)}"/><span>${right}</span></header>
  <div class="content">${content.join("")}</div>
  ${pages.length > 1 ? `<div class="num">Page ${i + 1} of ${pages.length}</div>` : ""}
  <footer>${site}</footer>
</section>`,
  );
}

/** The CSS for reportPages (and a one-page document in the same frame). */
export const REPORT_CSS = `
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body { font-family: -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif; color: #1c1c28; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .page { position: relative; width: ${PAGE.width}px; height: ${PAGE.height}px; overflow: hidden; page-break-after: always; break-after: page; }
  .page:last-child { page-break-after: auto; break-after: auto; }
  .page > header { position: absolute; left: ${SIDE}px; right: ${SIDE}px; top: 26px; height: 26px; display: flex; align-items: center; justify-content: space-between; border-bottom: 1.6px solid ${BRAND}; padding-bottom: 8px; }
  .page > header img { height: 16px; width: auto; }
  .page > header span { color: #9696a0; font-size: 8px; letter-spacing: 0.1px; }
  .page > .content { position: absolute; left: ${SIDE}px; right: ${SIDE}px; top: ${CONTENT_TOP}px; height: ${CONTENT_H}px; overflow: hidden; }
  .page > .num { position: absolute; right: ${SIDE}px; top: ${CONTENT_BOTTOM + 10}px; color: #a0a0ab; font-size: 7.5px; }
  .page > footer { position: absolute; left: ${SIDE}px; right: ${SIDE}px; bottom: 22px; height: 13px; line-height: 13px; background: ${BRAND}; color: #fff; text-align: center; font-size: 6.5px; letter-spacing: 0.3px; }
  .title { height: ${TITLE_H}px; }
  .title h1 { margin: 0; font-size: 19px; line-height: 24px; font-weight: 700; color: #111118; letter-spacing: -0.2px; }
  .title p { margin: 3px 0 0; color: #7a7a86; font-size: 8.5px; line-height: 12px; }
  .sec { padding-left: 8px; border-left: 2.5px solid ${BRAND}; margin-bottom: ${SECTION_AFTER}px; }
  .sec h2 { margin: 0; font-size: 12.5px; line-height: ${SECTION_TITLE_H}px; font-weight: 700; color: #16161f; }
  .sec h2 .cont { font-size: 8.5px; font-weight: 500; color: #9a9aa6; }
  .sec p { margin: 0; font-size: 8.5px; line-height: ${SECTION_SUB_H}px; color: #7a7a86; }
  table.t { width: 100%; border-collapse: separate; border-spacing: 0; table-layout: fixed; }
  table.t th { background: ${BRAND}; color: #fff; font-weight: 600; text-align: left; padding: 5px 8px; text-transform: uppercase; letter-spacing: 0.35px; font-size: inherit; white-space: normal !important; box-shadow: 1px 0 0 ${BRAND}; }
  table.t thead th { font-size: 0.85em; }
  table.t th:first-child { border-top-left-radius: 5px; }
  table.t th:last-child { border-top-right-radius: 5px; }
  table.t td { padding: 5px 8px; border-bottom: 1px solid #ececf3; vertical-align: top; color: #262633; }
  table.t tbody tr:nth-child(even) td { background: #f8f7fd; }
  table.t tr.total td { background: #f1e9fe; color: #14141e; font-weight: 700; border-bottom: 0; border-top: 1.5px solid ${BRAND}; }
  table.t td.empty { color: #9a9aa6; text-align: center; font-style: italic; }
  .r { text-align: right !important; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .c { overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: ${MAX_LINES}; word-break: break-word; }
  .r .c { display: block; }
  .doc { font-size: 10.5px; line-height: 15px; }`;

/** A whole report PDF document. */
export function reportDocument(tables: ExportTable[], o: ReportPagesOptions) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><style>${REPORT_CSS}</style></head><body>${reportPages(tables, o).join("")}</body></html>`;
}

/** A one-page document (e.g. the payment receipt) in the same frame: `body` is free HTML under the heading. */
export function singlePageDocument(heading: string, body: string, o: { period?: string; css?: string } = {}) {
  const right = esc(o.period ? o.period.replace(/[–—−]/g, "-") : new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }));
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><style>${REPORT_CSS}${o.css ?? ""}</style></head><body><section class="page">
  <header><img src="${LOGO_LOCKUP_PNG}" alt="${esc(SITE.name)}"/><span>${right}</span></header>
  <div class="content doc"><div class="title" style="height:auto;margin-bottom:14px"><h1>${esc(heading)}</h1></div>${body}</div>
  <footer>${esc(SITE.url.replace(/^https?:\/\//, ""))}</footer>
</section></body></html>`;
}
