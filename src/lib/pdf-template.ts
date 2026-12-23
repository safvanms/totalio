"use client";

import type { jsPDF } from "jspdf";
import { SITE } from "@/lib/site";
import { LOGO_PNG } from "@/lib/logo-png";

/**
 * Letterhead used by every PDF Totalio creates (reports, exports, payment
 * slips): logo + name at the top left, the date at the top right, a violet
 * rule under the header and a footer on each page (drawPdfFooter).
 *
 * Lay content out between PDF_CONTENT_TOP and (page height - PDF_CONTENT_BOTTOM),
 * then call applyPdfTemplate(doc) once, just before saving, to stamp every page.
 */

export const PDF_BRAND: [number, number, number] = [124, 50, 249]; // the logo violet
/** Side margin of the letterhead; content uses the same. */
export const PDF_MARGIN = 32;
/** First y content may use (below the header rule). */
export const PDF_CONTENT_TOP = 86;
/** Space kept clear at the bottom of each page for the footer bar. */
export const PDF_CONTENT_BOTTOM = 58;

/** autoTable margins that keep tables clear of the letterhead on every page. */
export const PDF_TABLE_MARGIN = { top: PDF_CONTENT_TOP, bottom: PDF_CONTENT_BOTTOM, left: PDF_MARGIN, right: PDF_MARGIN };

/** The Totalio logo (the same artwork as the app icon). */
function logo(doc: jsPDF, x: number, y: number, s: number) {
  doc.addImage(LOGO_PNG, "PNG", x, y, s, s, "totalio-logo", "FAST");
}

/** The footer's left text on PDFs for everyone; Business-only PDFs (tax invoices) pass their own. */
export const PDF_FOOTER_LEFT = `${SITE.name} - Privacy by Design`;

/**
 * The footer on the current page, along the bottom: `left` (small, grey, bold) on the left, the Totalio logo
 * with "Total" + violet "io" in the middle, and the website (small, violet) on the right.
 */
export function drawPdfFooter(doc: jsPDF, o: { left?: string; font?: string; margin?: number } = {}) {
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = o.margin ?? PDF_MARGIN;
  const font = o.font ?? "helvetica";
  const y = H - 24; // text baseline
  doc.setFont(font, "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(120, 120, 130);
  doc.text(o.left ?? PDF_FOOTER_LEFT, M, y);

  // Middle: logo + wordmark, centred together.
  const s = 16;
  doc.setFont(font, "bold");
  doc.setFontSize(12.5);
  const name = SITE.name;
  const split = /io$/i.test(name) ? name.length - 2 : name.length;
  const head = name.slice(0, split);
  const tail = name.slice(split);
  const tw = doc.getTextWidth(name);
  const gap = 5;
  const x0 = W / 2 - (s + gap + tw) / 2;
  logo(doc, x0, y - s / 2 - 4.4, s);
  doc.setTextColor(17, 17, 24);
  doc.text(head, x0 + s + gap, y);
  doc.setTextColor(...PDF_BRAND);
  doc.text(tail, x0 + s + gap + doc.getTextWidth(head), y);

  doc.setFont(font, "normal");
  doc.setFontSize(8);
  doc.setTextColor(...PDF_BRAND);
  doc.text(SITE.url.replace(/^https?:\/\//, ""), W - M, y, { align: "right" });
}

/** Stamps the letterhead on every page of the document. */
export function applyPdfTemplate(doc: jsPDF, date: Date = new Date()) {
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = PDF_MARGIN;
  const stamp = date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const pages = doc.getNumberOfPages();

  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    // Header: logo + "Total" + violet "io", date on the right.
    const s = 22;
    const top = 30;
    logo(doc, M, top, s);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(15);
    const name = SITE.name;
    const split = /io$/i.test(name) ? name.length - 2 : name.length;
    const tx = M + s + 8;
    const ty = top + s / 2 + 5.2;
    doc.setTextColor(17, 17, 24);
    doc.text(name.slice(0, split), tx, ty);
    doc.setTextColor(...PDF_BRAND);
    doc.text(name.slice(split), tx + doc.getTextWidth(name.slice(0, split)), ty);

    // Date: gray and a little smaller than the name.
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(128, 128, 140);
    doc.text(stamp, W - M - 8, ty, { align: "right" });

    doc.setFillColor(...PDF_BRAND);
    doc.rect(M, top + s + 7, W - 2 * M, 2.2, "F");

    // Footer: page number above the footer line.
    if (pages > 1) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(130, 130, 140);
      doc.text(`Page ${i} of ${pages}`, W - M, H - 46, { align: "right" });
    }
    drawPdfFooter(doc);
  }
  doc.setTextColor(25, 25, 35);
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(1);
}
