"use client";

import { loadFonts, type InvoiceFonts } from "@/lib/party-invoice-pdf";
import type { InvoicePage } from "@/lib/tax-invoice";

/*
 * The tax invoice (or bill) as a PDF, drawn in the browser (layout sketched in
 * src/lib/tax-invoice.ts). A bill uses the same page with Sl No, Item, Quantity,
 * Price and Total columns, and Total / Advance Paid / Grand Total. Drawn in Geist from /fonts for the "₹"; without it,
 * Helvetica and "Rs.".
 */

type RGB = [number, number, number];
const INK: RGB = [20, 20, 24];
const MUTED: RGB = [110, 110, 118];
const LINE: RGB = [60, 60, 66];
const FILL: RGB = [238, 238, 241];
/** The "Digitally Signed" stamp shown when no signature was added */
const STAMP: RGB = [21, 112, 74];

/**
 * @param money formats with the usual decimals, e.g. ₹10,500.00
 * @param date formats a YYYY-MM-DD for the page
 */
export async function taxInvoicePdf(p: InvoicePage, money: (n: number) => string, date: (key: string) => string, fonts?: InvoiceFonts | null): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const autoTable = (await import("jspdf-autotable")).default;
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 30;
  const CW = W - M * 2;

  const [f, { drawPdfFooter }] = await Promise.all([fonts === undefined ? loadFonts() : Promise.resolve(fonts), import("@/lib/pdf-template")]);
  let FONT = "helvetica";
  let safe = (s: string) => s.replace(/₹\s?/g, "Rs. ").replace(/[^\x00-\xFF€]/g, "");
  if (f) {
    doc.addFileToVFS("Geist-Regular.ttf", f.regular);
    doc.addFont("Geist-Regular.ttf", "Geist", "normal");
    doc.addFileToVFS("Geist-SemiBold.ttf", f.bold);
    doc.addFont("Geist-SemiBold.ttf", "Geist", "bold");
    FONT = "Geist";
    safe = (s: string) => s;
  }
  const amt = (n: number) => safe(`${n < 0 ? "-" : ""}${money(Math.abs(n))}`);
  const write = (text: string, x: number, y: number, o: { size?: number; bold?: boolean; color?: RGB; align?: "left" | "right" | "center"; maxWidth?: number } = {}) => {
    doc.setFont(FONT, o.bold ? "bold" : "normal");
    doc.setFontSize(o.size ?? 9);
    doc.setTextColor(...(o.color ?? INK));
    doc.text(safe(text), x, y, { align: o.align ?? "left", ...(o.maxWidth ? { maxWidth: o.maxWidth } : {}) });
  };
  const wrap = (text: string, width: number, size: number, bold = false) => {
    doc.setFont(FONT, bold ? "bold" : "normal");
    doc.setFontSize(size);
    return doc.splitTextToSize(safe(text), width) as string[];
  };
  const stroke = () => {
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.6);
  };

  /* Title */
  write(p.title, W / 2, 50, { size: 15, bold: true, align: "center" });

  /* Seller box */
  let y = 62;
  const top = y;
  const s = p.seller;
  let textX = M + 12;
  let logoH = 0;
  if (s.logo) {
    try {
      const props = doc.getImageProperties(s.logo);
      const maxW = 96;
      const maxH = 60;
      const k = Math.min(maxW / props.width, maxH / props.height);
      const w = props.width * k;
      logoH = props.height * k;
      doc.addImage(s.logo, props.fileType, M + 12, top + 12, w, logoH);
      // The details start right after the logo as drawn, so a square logo leaves no gap.
      textX = M + 12 + w + 14;
    } catch {
      /* an unreadable logo is left out */
    }
  }
  const textW = W - M - 12 - textX;
  y = top + 24;
  const nameLines = wrap(s.name, textW, 14, true);
  doc.setTextColor(...INK);
  doc.text(nameLines, textX, y);
  y += (nameLines.length - 1) * 16 + 14;
  if (s.address) {
    const addr = wrap(s.address, textW, 8.5);
    doc.setTextColor(...INK);
    doc.text(addr, textX, y, { lineHeightFactor: 1.35 });
    y += addr.length * 11.5 + 3;
  }
  const half = textX + textW / 2;
  const pair = (l: [string, string] | null, r: [string, string] | null) => {
    if (!l && !r) return;
    if (l) {
      write(`${l[0]}: `, textX, y, { size: 8.5 });
      write(l[1], textX + doc.getTextWidth(safe(`${l[0]}: `)), y, { size: 8.5, bold: true });
    }
    if (r) {
      write(`${r[0]}: `, half, y, { size: 8.5 });
      write(r[1], half + doc.getTextWidth(safe(`${r[0]}: `)), y, { size: 8.5, bold: true });
    }
    y += 12.5;
  };
  const bill = p.kind === "bill";
  pair(s.phone ? ["Phone", s.phone] : null, s.email ? ["Email", s.email] : null);
  // On an invoice GSTIN is always listed, left empty when there is none.
  if (!bill || s.gstin) pair(["GSTIN", s.gstin], s.state ? ["State", s.state] : null);
  else if (s.state) pair(["State", s.state], null);
  // Fields the person added: "Label: value", a long value wrapping under itself.
  const field = (label: string, value: string, x: number, width: number, size: number, step: number) => {
    const head = `${label}: `;
    write(head, x, y, { size });
    doc.setFont(FONT, "normal");
    doc.setFontSize(size);
    const indent = Math.min(doc.getTextWidth(safe(head)), width * 0.5);
    const lines = wrap(value, width - indent, size, true);
    lines.forEach((line, i) => write(line, x + indent, y + i * step, { size, bold: true }));
    y += lines.length * step;
  };
  for (const f of s.fields) field(f.label, f.value, textX, textW, 8.5, 12.5);
  const sellerBottom = Math.max(y + 2, top + 12 + logoH + 12);
  stroke();
  doc.rect(M, top, CW, sellerBottom - top);

  /* Bill To | Invoice Details */
  y = sellerBottom;
  const mid = M + CW * 0.52;
  doc.setFillColor(...FILL);
  doc.rect(M, y, CW, 16, "FD");
  doc.line(mid, y, mid, y + 16);
  write("Bill To:", M + 6, y + 11, { size: 8.5, bold: true });
  write(bill ? "Bill Details:" : "Invoice Details:", mid + 6, y + 11, { size: 8.5, bold: true });
  y += 16;
  const bodyTop = y;
  const c = p.customer;
  let ly = y + 13;
  const leftW = mid - M - 12;
  for (const line of wrap(c.name, leftW, 9.5, true)) {
    write(line, M + 6, ly, { size: 9.5, bold: true });
    ly += 12;
  }
  if (c.address) {
    for (const line of wrap(c.address, leftW, 8.5)) {
      write(line, M + 6, ly, { size: 8.5 });
      ly += 11;
    }
  }
  for (const [k, v] of [
    ["Contact No", c.phone],
    ["GSTIN", c.gstin],
    ["State", c.stateLabel],
  ] as const) {
    if (!v) continue;
    write(`${k}: `, M + 6, ly, { size: 8.5 });
    write(v, M + 6 + doc.getTextWidth(safe(`${k}: `)), ly, { size: 8.5, bold: true });
    ly += 11.5;
  }
  {
    const keep = y;
    y = ly;
    for (const f of c.fields) field(f.label, f.value, M + 6, leftW, 8.5, 11.5);
    ly = y;
    y = keep;
  }
  let ry = y + 13;
  for (const [k, v] of [
    ["No", p.number],
    ["Date", date(p.date)],
    ...(c.stateLabel && !bill ? [["Place of Supply", c.stateLabel] as const] : []),
  ] as const) {
    write(`${k}: `, mid + 6, ry, { size: 8.5 });
    write(v, mid + 6 + doc.getTextWidth(safe(`${k}: `)), ry, { size: 8.5, bold: true });
    ry += 11.5;
  }
  y = Math.max(ly, ry) + 2;
  stroke();
  doc.rect(M, bodyTop, CW, y - bodyTop);
  doc.line(mid, bodyTop, mid, y);

  /* Items */
  const t = p.totals;
  const cols = bill
    ? [
        { h: "Sl No", w: 40 },
        { h: "Item", w: 0 },
        { h: "Quantity", w: 64 },
        { h: "Price", w: 96 },
        { h: "Total", w: 104 },
      ]
    : t.hasTax
    ? [
        { h: "#", w: 22 },
        { h: "Item Name", w: 0 },
        { h: "HSN/ SAC", w: 55 },
        { h: "Quantity", w: 46 },
        { h: "Unit", w: 38 },
        { h: "Price/ Unit", w: 70 },
        { h: "GST", w: 66 },
        { h: "Amount", w: 80 },
      ]
    : [
        { h: "#", w: 22 },
        { h: "Item Name", w: 0 },
        { h: "HSN/ SAC", w: 62 },
        { h: "Quantity", w: 56 },
        { h: "Unit", w: 46 },
        { h: "Price/ Unit", w: 78 },
        { h: "Amount", w: 86 },
      ];
  cols[1].w = CW - cols.reduce((n, col) => n + col.w, 0);
  const right = new Set(bill ? [2, 3, 4] : t.hasTax ? [3, 5, 6, 7] : [3, 5, 6]);
  const QTY = bill ? 2 : 3;
  const qtyText = (n: number) => String(Number(n.toFixed(3)));
  const columnStyles = Object.fromEntries(cols.map((col, i) => [i, { cellWidth: col.w, halign: right.has(i) ? ("right" as const) : ("left" as const) }]));
  const tableStyle = {
    theme: "grid" as const,
    margin: { left: M, right: M, bottom: 60 },
    styles: { font: FONT, fontSize: 8.5, textColor: INK, lineColor: LINE, lineWidth: 0.6, cellPadding: { top: 4, bottom: 4, left: 4, right: 4 }, valign: "top" as const },
    headStyles: { fillColor: FILL, textColor: INK, fontStyle: "bold" as const },
    columnStyles,
  };
  autoTable(doc, {
    ...tableStyle,
    startY: y,
    head: [cols.map((col, i) => ({ content: safe(col.h), styles: { halign: right.has(i) ? ("right" as const) : ("left" as const) } }))],
    body: t.lines.map((l) =>
      bill
        ? [String(l.no), safe(l.name), qtyText(l.qty), amt(l.price), amt(l.amount)]
        : [
      String(l.no),
      safe(l.name),
      safe(l.hsn),
      qtyText(l.qty),
      safe(l.unit),
      amt(l.price),
      ...(t.hasTax ? [l.gst > 0 ? `${amt(l.tax)}\n(${Number(l.gst.toFixed(2))}%)` : "—"] : []),
      amt(l.amount),
          ],
    ),
  });
  let end = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y;

  // Room left on this page for the totals (about 150 + 14 per tax line), the signature box and the footer.
  const below = 150 + t.taxes.length * 15;
  const sign = 96;
  const footer = 46;
  const target = H - footer - sign - below;
  if (end < target) {
    // Stretch the table: its column lines run down to the Total row.
    stroke();
    let x = M;
    doc.line(M, end, M, target);
    for (const col of cols) {
      x += col.w;
      doc.line(x, end, x, target);
    }
    end = target;
  }
  autoTable(doc, {
    ...tableStyle,
    startY: end,
    body: [
      cols.map((_, i) => {
        if (i === 1) return "Total";
        if (i === QTY) return qtyText(t.qty);
        if (!bill && t.hasTax && i === 6) return amt(t.taxes.reduce((n, x) => n + x.amount, 0));
        if (i === cols.length - 1) return amt(t.total);
        return "";
      }),
    ],
    bodyStyles: { fontStyle: "bold" },
  });
  y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? end;

  /* Totals (right) and notes (left) */
  const need = 130 + t.taxes.length * 15 + sign + footer;
  if (y + need > H) {
    doc.addPage();
    y = 50;
  }
  const R = M + CW * 0.52;
  const kv = (k: string, v: string, bold = false) => [
    { content: safe(k), styles: { fontStyle: bold ? ("bold" as const) : ("normal" as const) } },
    { content: ":", styles: { halign: "center" as const } },
    { content: v, styles: { halign: "right" as const, fontStyle: bold ? ("bold" as const) : ("normal" as const) } },
  ];
  const totalsTop = y;
  autoTable(doc, {
    startY: y,
    theme: "plain",
    margin: { left: R, right: M },
    styles: { font: FONT, fontSize: 8.5, textColor: INK, cellPadding: { top: 3.5, bottom: 3.5, left: 6, right: 6 } },
    columnStyles: { 0: { cellWidth: W - M - R - 14 - 104 }, 1: { cellWidth: 14, cellPadding: { top: 3.5, bottom: 3.5, left: 0, right: 0 } }, 2: { cellWidth: 104 } },
    body: bill
      ? [
          kv("Total", amt(t.total)),
          ...(t.received > 0 ? [kv("Advance Paid", `- ${amt(t.received)}`)] : []),
          kv("Grand Total", amt(t.balance), true),
          [{ content: "Amount In Words :", colSpan: 3, styles: { fontStyle: "bold", fillColor: FILL } }],
          [{ content: safe(p.words), colSpan: 3 }],
        ]
      : [
      kv("Sub Total", amt(t.subTotal)),
      ...t.taxes.map((x) => kv(x.label, amt(x.amount))),
      kv("Total", amt(t.total), true),
      [{ content: "Invoice Amount In Words :", colSpan: 3, styles: { fontStyle: "bold", fillColor: FILL } }],
      [{ content: safe(p.words), colSpan: 3 }],
      kv("Received", amt(t.received)),
      kv("Balance", amt(t.balance), true),
    ],
    didDrawCell: (d) => {
      // A line under every row, like the template.
      stroke();
      doc.line(d.cell.x, d.cell.y + d.cell.height, d.cell.x + d.cell.width, d.cell.y + d.cell.height);
    },
  });
  const totalsEnd = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y;
  stroke();
  doc.rect(M, totalsTop, CW, totalsEnd - totalsTop);
  doc.line(R, totalsTop, R, totalsEnd);
  if (p.notes) {
    write("Notes:", M + 6, totalsTop + 13, { size: 8.5, bold: true });
    const lines = wrap(p.notes, R - M - 12, 8.5);
    doc.setTextColor(...MUTED);
    doc.text(lines, M + 6, totalsTop + 26, { lineHeightFactor: 1.35 });
  }

  /* Signature */
  y = totalsEnd + 14;
  doc.setFillColor(...FILL);
  doc.rect(R, y, W - M - R, 16, "FD");
  const forLine = wrap(`For ${s.name}:`, W - M - R - 12, 8.5, true)[0] ?? "";
  write(forLine, R + 6, y + 11, { size: 8.5, bold: true });
  stroke();
  doc.rect(R, y + 16, W - M - R, 64);
  if (s.signature) {
    try {
      // Fit inside the box, above the "Authorized Signatory" line: at most 140 × 36.
      const props = doc.getImageProperties(s.signature);
      const k = Math.min(140 / props.width, 36 / props.height);
      const w = props.width * k;
      const h = props.height * k;
      doc.addImage(s.signature, props.fileType, (R + W - M) / 2 - w / 2, y + 16 + 44 - h, w, h);
    } catch {
      /* an unreadable signature is left out */
    }
  } else {
    // No signature added: a "Digitally Signed" stamp in its place.
    const cx = (R + W - M) / 2;
    const sw = 150;
    const sh = 32;
    const sx = cx - sw / 2;
    const sy = y + 16 + 8;
    doc.setDrawColor(...STAMP);
    doc.setLineWidth(1);
    doc.roundedRect(sx, sy, sw, sh, 5, 5, "S");
    const ox = sx + 16;
    const oy = sy + sh / 2;
    // A filled badge with a bold white tick, drawn as one rounded stroke.
    doc.setFillColor(...STAMP);
    doc.circle(ox, oy, 8.5, "F");
    doc.setDrawColor(255, 255, 255);
    doc.setLineWidth(1.8);
    doc.setLineCap("round");
    doc.setLineJoin("round");
    doc.lines([[2.9, 2.9], [5.6, -6]], ox - 4.2, oy + 0.3, [1, 1], "S", false);
    doc.setLineCap("butt");
    doc.setLineJoin("miter");
    doc.setDrawColor(...STAMP);
    doc.setLineWidth(0.8);
    write("Digitally Signed", sx + 30, sy + 13, { size: 9, bold: true, color: STAMP });
    // A long name is shortened ("Century Universal Cri… · 22 Dec 2026") so the date always shows.
    const tail = ` · ${date(p.date)}`;
    let who = s.name || "Totalio";
    doc.setFont(FONT, "normal");
    doc.setFontSize(7);
    const room = sw - 38;
    if (doc.getTextWidth(safe(who + tail)) > room) {
      const dots = FONT === "helvetica" ? "..." : "…"; // Helvetica has no "…"
      while (who.length > 1 && doc.getTextWidth(safe(`${who}${dots}${tail}`)) > room) who = who.slice(0, -1);
      who = `${who.trimEnd()}${dots}`;
    }
    write(who + tail, sx + 30, sy + 24, { size: 7, color: STAMP });
  }
  write("Authorized Signatory", (R + W - M) / 2, y + 16 + 56, { size: 8.5, align: "center" });

  /* Footer on every page, the same as every Totalio PDF. */
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    drawPdfFooter(doc, { left: safe(p.footer.left), font: FONT, margin: M });
  }

  return doc.output("blob");
}
