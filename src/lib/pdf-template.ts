"use client";

import type { jsPDF } from "jspdf";
import { SITE } from "@/lib/site";

/**
 * Letterhead used by every PDF Totalio creates (reports, exports, payment
 * slips): logo + name at the top left, the date at the top right, a violet
 * rule under the header and a violet bar along the bottom of each page.
 *
 * Lay content out between PDF_CONTENT_TOP and (page height - PDF_CONTENT_BOTTOM),
 * then call applyPdfTemplate(doc) once, just before saving, to stamp every page.
 */

export const PDF_BRAND: [number, number, number] = [124, 34, 242];
/** Side margin of the letterhead; content uses the same. */
export const PDF_MARGIN = 32;
/** First y content may use (below the header rule). */
export const PDF_CONTENT_TOP = 86;
/** Space kept clear at the bottom of each page for the footer bar. */
export const PDF_CONTENT_BOTTOM = 54;

/** autoTable margins that keep tables clear of the letterhead on every page. */
export const PDF_TABLE_MARGIN = { top: PDF_CONTENT_TOP, bottom: PDF_CONTENT_BOTTOM, left: PDF_MARGIN, right: PDF_MARGIN };

function logo(doc: jsPDF, x: number, y: number, s: number) {
  // Rounded violet square
  doc.setFillColor(110, 48, 244);
  doc.roundedRect(x, y, s, s, s * 0.22, s * 0.22, "F");
  // Wallet glyph
  doc.setDrawColor(255, 255, 255);
  doc.setLineWidth(s * 0.075);
  doc.setLineJoin("round");
  doc.setLineCap("round");
  const wx = x + s * 0.24;
  const wy = y + s * 0.26;
  const ww = s * 0.52;
  const wh = s * 0.48;
  doc.roundedRect(wx, wy, ww, wh, s * 0.08, s * 0.08, "S");
  doc.line(wx, wy + wh * 0.3, wx + ww, wy + wh * 0.3);
  doc.setFillColor(255, 255, 255);
  doc.circle(wx + ww * 0.78, wy + wh * 0.64, s * 0.045, "F");
  doc.setLineCap("butt");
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

    doc.setFont("helvetica", "normal");
    doc.setFontSize(10.5);
    doc.setTextColor(17, 17, 24);
    doc.text(stamp, W - M - 8, ty, { align: "right" });

    doc.setFillColor(...PDF_BRAND);
    doc.rect(M, top + s + 7, W - 2 * M, 2.2, "F");

    // Footer: page number above a solid violet bar with the website in white, centred.
    if (pages > 1) {
      doc.setFontSize(8);
      doc.setTextColor(130, 130, 140);
      doc.text(`Page ${i} of ${pages}`, W - M, H - 38, { align: "right" });
    }
    const barH = 11;
    const barY = H - 32;
    doc.setFillColor(...PDF_BRAND);
    doc.rect(M, barY, W - 2 * M, barH, "F");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.5);
    doc.setTextColor(255, 255, 255);
    doc.text(SITE.url.replace(/^https?:\/\//, ""), W / 2, barY + barH / 2, { align: "center", baseline: "middle" });
  }
  doc.setTextColor(25, 25, 35);
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(1);
}
