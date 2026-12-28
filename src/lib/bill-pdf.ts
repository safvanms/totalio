"use client";

import type { jsPDF as JsPDF } from "jspdf";
import type { InvoiceFonts } from "@/lib/party-invoice-pdf";
import type { InvoicePage } from "@/lib/tax-invoice";

/*
 * A bill as a PDF: a lighter, modern page, unlike the boxed tax invoice.
 *
 *   [logo] Company name                                 Bill
 *          address · phone · added fields      Bill No.  BILL-0001
 *                                              Date:     28 Dec 2026
 *   ───────────────────────────────────────────────────────────────
 *   Bill To
 *   Customer name
 *   ⌖ address
 *   ☏ Contact No: …
 *
 *   ┌ No. │ Item            │ Quantity │   Price │    Total ┐  (grey header, lines between rows)
 *     1     Rice                    10    ₹75.00    ₹750.00
 *
 *   Amount in words / Notes             Total Items        13
 *                                       Total Amount  ₹910.00
 *                                       Advance Paid  - ₹100
 *                                      ╭ Grand Total  ₹810.00 ╮
 *
 *   Thank you for your support!
 *   Company name
 *   ─────────── Totalio footer (as on every Totalio PDF) ───────────
 */

type RGB = [number, number, number];
const INK: RGB = [17, 24, 39];
const MUTED: RGB = [107, 114, 128];
const LINE: RGB = [229, 231, 235];
const FILL: RGB = [243, 244, 246];

export async function billPdf(
  p: InvoicePage,
  money: (n: number) => string,
  date: (key: string) => string,
  doc: JsPDF,
  font: { name: string; safe: (s: string) => string },
): Promise<Blob> {
  const autoTable = (await import("jspdf-autotable")).default;
  const { drawPdfFooter } = await import("@/lib/pdf-template");
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 40;
  const CW = W - M * 2;
  const FOOTER = 60;
  const FONT = font.name;
  const safe = font.safe;
  const amt = (n: number) => safe(`${n < 0 ? "-" : ""}${money(Math.abs(n))}`);
  const qtyText = (n: number) => String(Number(n.toFixed(3)));
  const write = (text: string, x: number, y: number, o: { size?: number; bold?: boolean; color?: RGB; align?: "left" | "right" | "center" } = {}) => {
    doc.setFont(FONT, o.bold ? "bold" : "normal");
    doc.setFontSize(o.size ?? 9);
    doc.setTextColor(...(o.color ?? INK));
    doc.text(safe(text), x, y, { align: o.align ?? "left" });
  };
  const wrap = (text: string, width: number, size: number, bold = false) => {
    doc.setFont(FONT, bold ? "bold" : "normal");
    doc.setFontSize(size);
    return doc.splitTextToSize(safe(text), width) as string[];
  };
  const widthOf = (text: string, size: number, bold = false) => {
    doc.setFont(FONT, bold ? "bold" : "normal");
    doc.setFontSize(size);
    return doc.getTextWidth(safe(text));
  };
  const s = p.seller;
  const c = p.customer;
  const t = p.totals;

  /* Header: logo and company (left), "Bill" with its number and date (right) */
  const top = 46;
  const rightW = 170;
  write("Bill", W - M, top + 22, { size: 26, bold: true, align: "right" });
  const meta = (label: string, value: string, y: number) => {
    write(value, W - M, y, { size: 9, bold: true, align: "right" });
    write(label, W - M - widthOf(value, 9, true) - 8, y, { size: 9, color: MUTED, align: "right" });
  };
  meta("Bill No.", p.number, top + 42);
  meta("Date:", date(p.date), top + 57);

  let x = M;
  let logoH = 0;
  if (s.logo) {
    try {
      const props = doc.getImageProperties(s.logo);
      const k = Math.min(64 / props.width, 64 / props.height);
      const w = props.width * k;
      logoH = props.height * k;
      doc.addImage(s.logo, props.fileType, M, top, w, logoH);
      x = M + w + 16;
    } catch {
      /* an unreadable logo is left out */
    }
  }
  const leftW = W - M - rightW - x;
  const nameLines = wrap(s.name, leftW, 16, true);
  const sellerLines = [
    s.address,
    [s.phone && `Phone: ${s.phone}`, s.email].filter(Boolean).join("  ·  "),
    [s.gstin && `GSTIN: ${s.gstin}`, s.state && `State: ${s.state}`].filter(Boolean).join("  ·  "),
    ...s.fields.map((f) => `${f.label}: ${f.value}`),
  ].filter(Boolean) as string[];
  const details = sellerLines.flatMap((l) => wrap(l, leftW, 8.5));
  // The name (and any details) sit centred beside the logo; a tall block starts at its top.
  const blockH = nameLines.length * 18.5 + (details.length ? 4 + details.length * 11.5 : 0);
  let y = top + Math.max(0, (logoH - blockH) / 2) + 14;
  doc.setFont(FONT, "bold");
  doc.setFontSize(16);
  doc.setTextColor(...INK);
  doc.text(nameLines, x, y, { lineHeightFactor: 1.15 });
  y += (nameLines.length - 1) * 18.5 + 16;
  for (const line of details) {
    write(line, x, y, { size: 8.5, color: MUTED });
    y += 11.5;
  }
  y = Math.max(y, top + logoH, top + 64) + 14;
  doc.setDrawColor(...LINE);
  doc.setLineWidth(1);
  doc.line(M, y, W - M, y);

  /* Bill To */
  y += 24;
  write("Bill To", M, y, { size: 10, color: MUTED });
  if (c.name) {
    y += 19;
    for (const line of wrap(c.name, CW, 14, true)) {
      write(line, M, y, { size: 14, bold: true });
      y += 17;
    }
    y -= 17;
  }
  const iconLine = (draw: (cx: number, cy: number) => void, text: string) => {
    const lines = wrap(text, CW - 20, 9);
    y += 17;
    draw(M + 5, y - 3);
    lines.forEach((l, i) => write(l, M + 20, y + i * 12, { size: 9 }));
    y += (lines.length - 1) * 12;
  };
  const pin = (cx: number, cy: number) => {
    doc.setFillColor(...MUTED);
    doc.circle(cx, cy - 1.6, 3.4, "F");
    doc.triangle(cx - 3, cy - 0.2, cx + 3, cy - 0.2, cx, cy + 4.4, "F");
    doc.setFillColor(255, 255, 255);
    doc.circle(cx, cy - 1.6, 1.3, "F");
  };
  const phone = (cx: number, cy: number) => {
    doc.setDrawColor(...MUTED);
    doc.setLineWidth(1.1);
    doc.roundedRect(cx - 2.8, cy - 5, 5.6, 9.4, 1.2, 1.2, "S");
    doc.setFillColor(...MUTED);
    doc.circle(cx, cy + 2.6, 0.7, "F");
  };
  if (c.address) iconLine(pin, c.address);
  if (c.phone) iconLine(phone, `Contact No: ${c.phone}`);
  for (const f of c.fields) {
    const lines = wrap(`${f.label}: ${f.value}`, CW - 20, 9);
    y += 15;
    lines.forEach((l, i) => write(l, M + 20, y + i * 12, { size: 9, color: MUTED }));
    y += (lines.length - 1) * 12;
  }

  /* Items: grey header, a light line between rows, no boxes */
  y += 22;
  const cols = [
    { h: "No.", w: 44 },
    { h: "Item", w: 0 },
    { h: "Quantity", w: 74 },
    { h: "Price", w: 90 },
    { h: "Total", w: 96 },
  ];
  cols[1].w = CW - cols.reduce((n, col) => n + col.w, 0);
  const right = new Set([2, 3, 4]);
  autoTable(doc, {
    startY: y,
    theme: "plain",
    margin: { left: M, right: M, top: 50, bottom: FOOTER + 16 },
    styles: { font: FONT, fontSize: 9.5, textColor: INK, cellPadding: { top: 8, bottom: 8, left: 10, right: 10 }, valign: "middle" },
    headStyles: { fillColor: FILL, fontStyle: "bold", fontSize: 9.5 },
    columnStyles: Object.fromEntries(cols.map((col, i) => [i, { cellWidth: col.w, halign: right.has(i) ? ("right" as const) : ("left" as const) }])),
    head: [cols.map((col, i) => ({ content: safe(col.h), styles: { halign: right.has(i) ? ("right" as const) : ("left" as const) } }))],
    body: t.lines.map((l) => [String(l.no), safe(l.name), qtyText(l.qty), amt(l.price), amt(l.amount)]),
    didDrawCell: (d) => {
      if (d.section !== "body") return;
      doc.setDrawColor(...LINE);
      doc.setLineWidth(0.8);
      doc.line(d.cell.x, d.cell.y + d.cell.height, d.cell.x + d.cell.width, d.cell.y + d.cell.height);
    },
  });
  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 20;

  /* Totals (right), amount in words and notes (left) */
  const boxW = 210;
  const bx = W - M - boxW;
  const rows: [string, string][] = [
    ["Total Items", qtyText(t.qty)],
    ["Total Amount", amt(t.total)],
    ...(t.received > 0 ? ([["Advance Paid", `- ${amt(t.received)}`]] as [string, string][]) : []),
  ];
  const leftColW = bx - M - 24;
  const words = wrap(p.words, leftColW, 9);
  const notes = p.notes ? wrap(p.notes, leftColW, 9) : [];
  const need = Math.max(rows.length * 26 + 56, 40 + words.length * 12 + (notes.length ? 26 + notes.length * 12 : 0)) + 70;
  if (y + need > H - FOOTER) {
    doc.addPage();
    y = 56;
  }
  const sumTop = y;
  for (const [k, v] of rows) {
    y += 16;
    write(k, bx + 14, y, { size: 9.5 });
    write(v, W - M - 14, y, { size: 9.5, align: "right" });
    y += 10;
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.8);
    doc.line(bx + 14, y, W - M - 14, y);
  }
  y += 10;
  doc.setFillColor(...FILL);
  doc.roundedRect(bx, y, boxW, 38, 9, 9, "F");
  write("Grand Total", bx + 14, y + 24, { size: 12, bold: true });
  write(amt(t.balance), W - M - 14, y + 24, { size: 13, bold: true, align: "right" });
  const sumEnd = y + 38;

  let ly = sumTop + 16;
  write("Amount in words", M, ly, { size: 8.5, color: MUTED });
  ly += 14;
  words.forEach((l) => {
    write(l, M, ly, { size: 9, bold: true });
    ly += 12;
  });
  if (notes.length) {
    ly += 12;
    write("Notes", M, ly, { size: 8.5, color: MUTED });
    ly += 14;
    notes.forEach((l) => {
      write(l, M, ly, { size: 9 });
      ly += 12;
    });
  }

  /* Thank you */
  y = Math.max(sumEnd, ly) + 34;
  if (y + 30 > H - FOOTER) {
    doc.addPage();
    y = 56;
  }
  write("Thank you for your support!", M, y, { size: 11, bold: true });
  write(wrap(s.name, CW, 9)[0] ?? "", M, y + 16, { size: 9, color: MUTED });

  /* Footer on every page, the same as every Totalio PDF. */
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    drawPdfFooter(doc, { left: safe(p.footer.left), font: FONT, margin: M });
  }
  return doc.output("blob");
}
