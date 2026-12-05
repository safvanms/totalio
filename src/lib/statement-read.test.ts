import { describe, expect, it, vi } from "vitest";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

// The browser build of pdf.js needs a worker file; tests use the Node build.
vi.mock("pdfjs-dist", async () => {
  const m = await import("pdfjs-dist/legacy/build/pdf.mjs");
  return { ...m, GlobalWorkerOptions: { workerSrc: "" } };
});

import { readStatementFile } from "./statement-read";
import { parseStatementTable } from "./statement-parse";

const shops = ["RAVI TEXTILES", "SWIGGY", "MILMA BOOTH", "KSEB LTD", "INDIAN OIL PETROL", "APOLLO PHARMACY"];

/** An SBI-like PDF: dates and narrations wrap, newest last, header repeated on every page. */
function statementPdf(valign: "top" | "middle", rows: number) {
  const doc = new jsPDF();
  doc.text("STATE BANK OF INDIA", 14, 15);
  let balance = 100000;
  const body: string[][] = [];
  for (let i = 0; i < rows; i++) {
    const day = String((i % 28) + 1).padStart(2, "0");
    const month = i < 28 ? "Nov" : "Dec";
    const amt = 100 + i * 7;
    const credit = i % 10 === 0;
    balance += credit ? amt : -amt;
    const narration = credit
      ? `BY TRANSFER-UPI/CR/4338${String(i).padStart(8, "0")}/FRIEND ${i}/FDRL/friend${i}@okicici/share`
      : `TO TRANSFER-UPI/DR/4338${String(i).padStart(8, "0")}/${shops[i % shops.length]}/SBIN/shop${i}@okaxis/Payment`;
    const fmt = (n: number) => n.toLocaleString("en-IN", { minimumFractionDigits: 2 });
    body.push([`${day} ${month} 2026`, `${day} ${month} 2026`, narration, `TRANSFER TO ${4800 + i}`, credit ? "" : fmt(amt), credit ? fmt(amt) : "", fmt(balance)]);
  }
  autoTable(doc, {
    startY: 24,
    head: [["Txn Date", "Value\nDate", "Description", "Ref No./Cheque\nNo.", "Debit", "Credit", "Balance"]],
    body,
    styles: { fontSize: 8, valign },
    columnStyles: { 0: { cellWidth: 16 }, 1: { cellWidth: 16 }, 2: { cellWidth: 62 } },
  });
  return new File([doc.output("arraybuffer")], "statement.pdf", { type: "application/pdf" });
}

describe("PDF statements", () => {
  for (const valign of ["top", "middle"] as const) {
    it(`reads every row of a multi-page statement (cells aligned ${valign})`, async () => {
      const { table, context } = await readStatementFile(statementPdf(valign, 45));
      const r = parseStatementTable(table, { today: "2026-12-31", cutoff: "2025-12-01", context });
      expect(r.bank).toBe("SBI");
      expect(r.rows).toHaveLength(45);
      expect(r.unsure).toBe(0);
      expect(r.rows.filter((x) => x.type === "credit")).toHaveLength(5);
      expect(r.rows[1]).toMatchObject({ date: "2026-11-02", type: "debit", amount: 107 });
      // The PDF breaks "SWIGGY" across two lines; that can come back as "Swig Gy".
      expect(r.rows[1].particular).toMatch(/^Swig ?gy$/i);
      expect(r.rows[44]).toMatchObject({ date: "2026-12-17", amount: 408, particular: "Milma Booth" });
    }, 30000);
  }
});
