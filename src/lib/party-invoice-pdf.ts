"use client";

import type { PartyInvoice } from "@/lib/party-invoice";

/*
 * The Credit Book invoice as a PDF, drawn in the browser, following the
 * invoice template (see the sketch in party-invoice.ts). It draws in Geist,
 * served from /fonts, because the built-in PDF fonts have no "₹"; if the font
 * can't be loaded it falls back to Helvetica and writes "Rs." instead.
 */

export interface InvoiceFonts {
  /** base64 TTF */
  regular: string;
  bold: string;
}

let fontsOnce: Promise<InvoiceFonts | null> | null = null;

async function toBase64(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`font ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export function loadFonts(): Promise<InvoiceFonts | null> {
  fontsOnce ??= Promise.all([toBase64("/fonts/Geist-Regular.ttf"), toBase64("/fonts/Geist-SemiBold.ttf")])
    .then(([regular, bold]) => ({ regular, bold }))
    .catch(() => {
      fontsOnce = null; // try again next time
      return null;
    });
  return fontsOnce;
}

/**
 * @param money formats with the usual decimals, e.g. ₹300.00
 * @param fonts the fonts to draw with; loaded from /fonts when left out
 */
export async function invoicePdf(inv: PartyInvoice, money: (n: number) => string, date: (key: string) => string, fonts?: InvoiceFonts | null): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const autoTable = (await import("jspdf-autotable")).default;
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 48;
  const ink: [number, number, number] = [17, 17, 17];
  const grey: [number, number, number] = [150, 150, 155];

  const f = fonts === undefined ? await loadFonts() : fonts;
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
  const amount = (n: number) => safe(`${n < 0 ? "-" : ""}${money(Math.abs(n))}`);
  const write = (text: string, x: number, y: number, o: { size?: number; bold?: boolean; color?: [number, number, number]; align?: "left" | "right" | "center" } = {}) => {
    doc.setFont(FONT, o.bold ? "bold" : "normal");
    doc.setFontSize(o.size ?? 11);
    doc.setTextColor(...(o.color ?? ink));
    doc.text(safe(text), x, y, { align: o.align ?? "left" });
  };

  // Company name, and "Invoice" on the right
  let y = 72;
  doc.setFont(FONT, "bold");
  doc.setFontSize(22);
  const name = doc.splitTextToSize(safe(inv.company.name), W / 2 + 20) as string[];
  doc.setTextColor(...ink);
  doc.text(name, M, y);
  write(inv.kind, W - M, y, { size: 22, bold: true, align: "right" });
  y += (name.length - 1) * 26 + 28;

  // Left: address, phone, email (and the biller). Right: date and invoice number.
  const LH = 17;
  const top = y;
  doc.setFont(FONT, "normal");
  doc.setFontSize(11);
  const address = inv.company.address ? (doc.splitTextToSize(safe(inv.company.address), W / 2 - M + 20) as string[]) : [];
  doc.setTextColor(...ink);
  if (address.length) doc.text(address, M, y, { lineHeightFactor: LH / 11 });
  y += address.length * LH;
  for (const [label, value] of [
    ["Phone", inv.company.phone],
    ["Email", inv.company.email],
    ["Billed by", inv.company.biller],
  ] as const) {
    if (!value) continue;
    write(label, M, y);
    write(":", M + 58, y);
    write(value, M + 70, y);
    y += LH;
  }
  const R = W / 2 + 40;
  write("Date", R, top);
  write(":", R + 112, top);
  write(date(inv.date), W - M, top, { align: "right" });
  write(`${inv.kind} Number`, R, top + LH);
  write(":", R + 112, top + LH);
  write(inv.number, W - M, top + LH, { align: "right" });
  y = Math.max(y, top + LH * 2) + 26;

  // Customer
  write("Customer Name", M, y);
  write(":", M + 100, y);
  write(inv.customer.name, M + 116, y);
  if (inv.customer.phone) {
    write("Number :", R + 50, y);
    write(inv.customer.phone, W - M, y, { align: "right" });
  }
  y += 24;

  autoTable(doc, {
    startY: y,
    margin: { left: M, right: M, bottom: 150 },
    head: [["Sl No", "Description", "Date", "Amount"]],
    body: inv.rows.map((r) => [String(r.no), safe(r.description), safe(date(r.date)), amount(r.amount)]),
    theme: "plain",
    styles: { font: FONT, fontSize: 11, textColor: ink, cellPadding: { top: 6, bottom: 6, left: 0, right: 0 }, valign: "top" },
    headStyles: { fontStyle: "bold", fontSize: 12, cellPadding: { top: 9, bottom: 9, left: 0, right: 0 } },
    columnStyles: { 0: { cellWidth: 70 }, 2: { cellWidth: 100 }, 3: { cellWidth: 90, halign: "right" } },
    didParseCell: (d) => {
      if (d.column.index === 3) d.cell.styles.halign = "right";
      if (d.section === "body" && d.row.index === 0) d.cell.styles.cellPadding = { top: 18, bottom: 6, left: 0, right: 0 };
    },
    // Lines above and below the column names
    didDrawCell: (d) => {
      if (d.section !== "head") return;
      doc.setDrawColor(...ink);
      doc.setLineWidth(1);
      doc.line(d.cell.x, d.cell.y, d.cell.x + d.cell.width, d.cell.y);
      doc.line(d.cell.x, d.cell.y + d.cell.height, d.cell.x + d.cell.width, d.cell.y + d.cell.height);
    },
  });

  // Total, a line and the closing words, at the foot of the last page
  const end = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y;
  const foot = H - 150;
  if (end > foot - 10) doc.addPage();
  write(`${inv.totalLabel} :   ${amount(Math.abs(inv.total))}`, W - M, foot, { size: 13, bold: true, align: "right" });
  doc.setDrawColor(...ink);
  doc.setLineWidth(1);
  doc.line(M, foot + 22, W - M, foot + 22);
  write(inv.footer.note, W / 2, foot + 50, { size: 9.5, align: "center" });
  write(inv.footer.thanks, W / 2, foot + 68, { size: 11, bold: true, align: "center" });
  write(inv.footer.brand, W / 2, foot + 98, { size: 10.5, bold: true, color: grey, align: "center" });

  return doc.output("blob");
}

/** Saves the PDF to the person's device. */
export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
