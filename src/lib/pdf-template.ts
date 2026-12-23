"use client";

import type { jsPDF } from "jspdf";
import { SITE } from "@/lib/site";
import { LOGO_LOCKUP_PNG, LOGO_LOCKUP_RATIO } from "@/lib/logo-png";

/**
 * Letterhead used by every PDF Totalio creates. Two looks:
 * - Reports, exports and payment slips: a small logo and wordmark at the top left, the period (or the date) at the
 *   top right, a thin violet rule, and a violet bar with the website along the bottom of each page.
 * - Business statements (`business`: Income & Expense), like the tax invoice: a larger logo, the date and a thicker
 *   rule, and drawPdfFooter (text on the left, logo in the middle, website on the right).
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

/** The Totalio logo with its "Totalio" wordmark, as the app shows it, `h` points tall. Returns its width. */
function lockup(doc: jsPDF, x: number, y: number, h: number) {
  const w = h * LOGO_LOCKUP_RATIO;
  doc.addImage(LOGO_LOCKUP_PNG, "PNG", x, y, w, h, "totalio-lockup", "FAST");
  return w;
}

/** The footer's left text on PDFs for everyone; Business-only PDFs (tax invoices) pass their own. */
export const PDF_FOOTER_LEFT = `${SITE.name} - Privacy by Design`;
/** The footer's left text on Business statements (Income & Expense). */
export const PDF_FOOTER_LEFT_BUSINESS = `${SITE.name} Business - Privacy by Design`;

/**
 * The footer on the current page, along the bottom: `left` (small, grey, bold) on the left, the Totalio logo
 * with its "Totalio" wordmark (an image, as the app shows it) in the middle, and the website (small, violet) on the right.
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

  // Middle: the logo and wordmark, centred.
  const h = 16;
  lockup(doc, W / 2 - (h * LOGO_LOCKUP_RATIO) / 2, y - h / 2 - 2.6, h);

  doc.setFont(font, "normal");
  doc.setFontSize(8);
  doc.setTextColor(...PDF_BRAND);
  doc.text(SITE.url.replace(/^https?:\/\//, ""), W - M, y, { align: "right" });
}

/** The report footer: a violet bar across the bottom of the page with the website in white, centred. */
function drawPdfBar(doc: jsPDF) {
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = PDF_MARGIN;
  const h = 11;
  const top = H - 26;
  doc.setFillColor(...PDF_BRAND);
  doc.rect(M, top, W - 2 * M, h, "F");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.5);
  doc.setTextColor(255, 255, 255);
  doc.text(SITE.url.replace(/^https?:\/\//, ""), W / 2, top + h / 2 + 2.3, { align: "center" });
}

export type PdfTemplateOptions = {
  /** Shown at the top right of reports, e.g. "01 Dec 2026 - 31 Dec 2026". Defaults to today's date. */
  period?: string;
  /** The Business statement look (Income & Expense), like the tax invoice. */
  business?: boolean;
  date?: Date;
};

/** Stamps the letterhead on every page of the document. */
export function applyPdfTemplate(doc: jsPDF, o: PdfTemplateOptions = {}) {
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = PDF_MARGIN;
  const stamp = (o.date ?? new Date()).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const pages = doc.getNumberOfPages();

  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    if (o.business) {
      // Header: the logo and wordmark, the date on the right, a thick rule.
      const s = 22;
      const top = 30;
      lockup(doc, M, top, s);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      doc.setTextColor(128, 128, 140);
      doc.text(stamp, W - M - 8, top + s / 2 + 3.2, { align: "right" });
      doc.setFillColor(...PDF_BRAND);
      doc.rect(M, top + s + 7, W - 2 * M, 2.2, "F");
    } else {
      // Header: a small logo and wordmark, the period (or date) on the right, a thin rule.
      const s = 16;
      const top = 20;
      lockup(doc, M, top, s);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(150, 150, 160);
      doc.text(o.period ? o.period.replace(/[–—−]/g, "-") : stamp, W - M, top + s / 2 + 2.6, { align: "right" });
      doc.setFillColor(...PDF_BRAND);
      doc.rect(M, top + s + 7, W - 2 * M, 1.6, "F");
    }

    // Page number above the footer.
    if (pages > 1) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(130, 130, 140);
      doc.text(`Page ${i} of ${pages}`, W - M, H - 46, { align: "right" });
    }
    if (o.business) drawPdfFooter(doc, { left: PDF_FOOTER_LEFT_BUSINESS });
    else drawPdfBar(doc);
  }
  doc.setTextColor(25, 25, 35);
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(1);
}
