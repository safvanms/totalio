"use client";

import type { PaymentRow } from "@/lib/billing";
import { SITE } from "@/lib/site";

/**
 * Payment slip (receipt) for one Razorpay payment, built in the browser as a
 * PDF. Built-in PDF fonts can't draw "₹", so amounts are written as "INR 199.00".
 */

const fmtDate = (iso: string | null, time = false) =>
  iso
    ? new Date(iso).toLocaleString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        ...(time ? { hour: "2-digit", minute: "2-digit", hour12: true } : {}),
      })
    : "-";

const METHODS: Record<string, string> = {
  upi: "UPI",
  card: "Card",
  netbanking: "Net banking",
  wallet: "Wallet",
  emi: "EMI",
  paylater: "Pay later",
  bank_transfer: "Bank transfer",
};

function amountText(minor: number, currency: string) {
  return `${currency} ${(minor / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export async function downloadPaymentSlip(p: PaymentRow, customer: { name: string; email: string }) {
  const { jsPDF } = await import("jspdf");
  const autoTable = (await import("jspdf-autotable")).default;
  const { applyPdfTemplate, PDF_BRAND, PDF_CONTENT_TOP, PDF_MARGIN, PDF_TABLE_MARGIN } = await import("./pdf-template");
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const M = PDF_MARGIN;
  const safe = (s: string) => s.replace(/₹/g, "INR ").replace(/[^\x00-\xFF]/g, "");
  const receiptNo = `TIO-${(p.paymentId ?? p.id).replace(/^pay_/, "").toUpperCase()}`;
  const amount = amountText(p.amount, p.currency);
  const plan = p.planName ? `${p.planName} plan` : "Totalio plan";

  // Title (the letterhead is stamped at the end)
  doc.setTextColor(17, 17, 24);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text("Payment receipt", M, PDF_CONTENT_TOP + 10);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(110, 110, 120);
  doc.text(`${receiptNo}  -  ${SITE.url.replace(/^https?:\/\//, "")}`, M, PDF_CONTENT_TOP + 26);

  // From / billed to
  let y = PDF_CONTENT_TOP + 62;
  doc.setTextColor(110, 110, 120);
  doc.setFontSize(9);
  doc.text("FROM", M, y);
  doc.text("BILLED TO", W / 2 + 10, y);
  doc.setTextColor(25, 25, 35);
  doc.setFontSize(10.5);
  const from = [SITE.owner, ...SITE.address.split("\n").map((l) => l.trim()).filter(Boolean), SITE.email].map(safe);
  const to = [customer.name || customer.email, customer.email].filter((v, i, a) => v && a.indexOf(v) === i).map(safe);
  doc.setFont("helvetica", "bold");
  doc.text(from[0], M, y + 18);
  doc.text(doc.splitTextToSize(to[0], W / 2 - M - 10), W / 2 + 10, y + 18);
  doc.setFont("helvetica", "normal");
  from.slice(1).forEach((l, i) => doc.text(l, M, y + 34 + i * 14));
  to.slice(1).forEach((l, i) => doc.text(l, W / 2 + 10, y + 34 + i * 14));
  y += 34 + Math.max(from.length - 1, to.length - 1) * 14 + 18;

  // Paid stamp
  doc.setFillColor(236, 253, 245);
  doc.setDrawColor(16, 185, 129);
  doc.roundedRect(M, y, W - 2 * M, 54, 6, 6, "FD");
  doc.setTextColor(6, 95, 70);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("PAID", M + 16, y + 22);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(`on ${fmtDate(p.paidAt, true)}`, M + 16, y + 39);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.text(amount, W - M - 16, y + 35, { align: "right" });
  y += 78;

  // Item
  doc.setTextColor(25, 25, 35);
  autoTable(doc, {
    startY: y,
    head: [["Description", "Access period", "Amount"]],
    body: [[`${SITE.name} - ${plan}`, `${fmtDate(p.periodStart)} to ${fmtDate(p.periodEnd)}`, amount]],
    foot: [["", "Total paid", amount]],
    theme: "striped",
    styles: { fontSize: 10, cellPadding: 8 },
    headStyles: { fillColor: PDF_BRAND, textColor: 255 },
    footStyles: { fillColor: [243, 236, 254], textColor: [20, 20, 30], fontStyle: "bold" },
    columnStyles: { 2: { halign: "right" } },
    margin: PDF_TABLE_MARGIN,
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 26;

  // Payment details
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("Payment details", M, y);
  autoTable(doc, {
    startY: y + 8,
    body: [
      ["Receipt number", receiptNo],
      ["Status", "Paid"],
      ["Payment date", fmtDate(p.paidAt, true)],
      ["Plan", plan],
      ["Access valid from", fmtDate(p.periodStart)],
      ["Access valid until", fmtDate(p.periodEnd)],
      ["Amount", amount],
      ["Currency", p.currency],
      ["Payment gateway", "Razorpay"],
      ["Payment method", p.method ? (METHODS[p.method] ?? p.method) : "-"],
      ["Razorpay order ID", p.orderId ?? "-"],
      ["Razorpay payment ID", p.paymentId ?? "-"],
      ["Customer", to.join(" / ")],
    ].map((r) => r.map(safe)),
    theme: "plain",
    styles: { fontSize: 10, cellPadding: { top: 5, bottom: 5, left: 0, right: 8 } },
    columnStyles: { 0: { textColor: [110, 110, 120], cellWidth: 150 }, 1: { textColor: [25, 25, 35] } },
    margin: PDF_TABLE_MARGIN,
    didDrawCell: (d) => {
      if (d.section === "body" && d.column.index === 1) {
        doc.setDrawColor(230, 230, 236);
        doc.line(M, d.cell.y + d.cell.height, W - M, d.cell.y + d.cell.height);
      }
    },
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 28;

  // Notes
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(110, 110, 120);
  const notes = [
    "One-time payment with no auto-renewal. Payments are non-refundable as per our Refund & Cancellation Policy.",
    `This is a computer-generated receipt and does not need a signature. Questions? Write to ${SITE.email}.`,
  ];
  doc.text(doc.splitTextToSize(notes.join("\n"), W - 2 * M), M, y);
  doc.text(`Generated ${fmtDate(new Date().toISOString(), true)}`, M, y + 34);

  applyPdfTemplate(doc);

  doc.save(`totalio-payment-receipt-${(p.paidAt ?? p.createdAt).slice(0, 10)}.pdf`);
}
