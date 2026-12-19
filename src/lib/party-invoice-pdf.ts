"use client";

import type { PartyInvoice } from "@/lib/party-invoice";

/*
 * The Credit Book invoice as a PDF, drawn in the browser (its own plain layout,
 * not the Totalio report letterhead). Built-in PDF fonts can't draw "₹", so it
 * is written as "Rs.".
 */

const pdfSafe = (s: string) => s.replace(/₹\s?/g, "Rs. ").replace(/[^\x00-\xFF€]/g, "");

export async function invoicePdf(inv: PartyInvoice, money: (n: number) => string, date: (key: string) => string): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const autoTable = (await import("jspdf-autotable")).default;
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const M = 48;
  const ink: [number, number, number] = [17, 17, 24];
  const grey: [number, number, number] = [110, 110, 120];
  const amount = (n: number) => pdfSafe(`${n < 0 ? "- " : ""}${money(Math.abs(n))}`);

  // Concern name, then who issued it and when
  let y = 64;
  doc.setTextColor(...ink);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(22);
  const title = doc.splitTextToSize(pdfSafe(inv.title), W - M * 2 - 90) as string[];
  doc.text(title, M, y);
  doc.setFontSize(10);
  doc.setTextColor(...grey);
  doc.text(inv.kind.toUpperCase(), W - M, y, { align: "right" });
  y += (title.length - 1) * 24 + 20;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  if (inv.issued) {
    doc.text(pdfSafe(inv.issued), M, y);
    y += 15;
  }
  doc.setTextColor(...ink);
  doc.text(pdfSafe(inv.to), M, y);
  y += 14;

  doc.setDrawColor(200, 200, 208);
  doc.setLineWidth(0.8);
  doc.line(M, y, W - M, y);
  y += 14;

  autoTable(doc, {
    startY: y,
    margin: { left: M, right: M },
    head: [["No", "Amount", "Date", "Description"]],
    body: inv.rows.map((r) => [String(r.no), amount(r.amount), pdfSafe(date(r.date)), pdfSafe(r.description)]),
    foot: [["", amount(inv.total), "", inv.total < 0 ? "Total (paid in advance)" : "Total"]],
    theme: "plain",
    styles: { font: "helvetica", fontSize: 10, textColor: ink, cellPadding: { top: 6, bottom: 6, left: 6, right: 6 }, lineColor: [230, 230, 236], lineWidth: { bottom: 0.5 } },
    headStyles: { fontStyle: "bold", textColor: grey, fontSize: 9, lineWidth: { bottom: 0.8 }, lineColor: [200, 200, 208] },
    footStyles: { fontStyle: "bold", fontSize: 11, textColor: ink, lineWidth: { top: 0.8 }, lineColor: [200, 200, 208] },
    columnStyles: { 0: { cellWidth: 36 }, 1: { cellWidth: 110, halign: "right" }, 2: { cellWidth: 90 } },
    didParseCell: (d) => {
      if (d.column.index === 1) d.cell.styles.halign = "right";
    },
  });

  // Footer line and name, under the table
  const end = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y;
  let fy = end + 28;
  if (fy > doc.internal.pageSize.getHeight() - 60) {
    doc.addPage();
    fy = 64;
  }
  doc.setDrawColor(200, 200, 208);
  doc.line(M, fy, W - M, fy);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...grey);
  doc.text(inv.footer, W / 2, fy + 18, { align: "center" });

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
