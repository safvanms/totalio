import { esc, shareHtmlAsPdf } from "~/features/data/files";
import type { PartyInvoice } from "@/lib/party-invoice";

/*
 * The Credit Book invoice on the phone: the same page as the website's
 * (src/lib/party-invoice-pdf.ts), drawn as HTML by the phone's print engine,
 * then handed to the share sheet (WhatsApp, Save to Files, Drive…).
 * Its own plain layout, not the Totalio report letterhead.
 */

function invoiceHtml(inv: PartyInvoice, money: (n: number) => string, date: (key: string) => string) {
  const amount = (n: number) => `${n < 0 ? "− " : ""}${money(Math.abs(n))}`;
  const rows = inv.rows
    .map((r) => `<tr><td>${r.no}</td><td class="num">${esc(amount(r.amount))}</td><td>${esc(date(r.date))}</td><td>${esc(r.description)}</td></tr>`)
    .join("");
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><style>
  @page { margin: 40px 44px; }
  body { font-family: -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif; color: #111118; font-size: 12px; }
  .top { display:flex; justify-content:space-between; align-items:flex-start; gap:16px; }
  h1 { font-size: 26px; font-weight: 800; margin: 0; letter-spacing: -0.01em; }
  .kind { color:#6e6e78; font-size: 11px; font-weight: 700; letter-spacing: .08em; padding-top: 8px; }
  .issued { color:#6e6e78; margin: 6px 0 2px; }
  .to { margin: 0 0 12px; }
  hr { border: 0; border-top: 1px solid #c8c8d0; margin: 0; }
  table { width: 100%; border-collapse: collapse; margin: 10px 0 0; }
  th { text-align: left; color:#6e6e78; font-size: 11px; font-weight: 700; padding: 8px 6px; border-bottom: 1px solid #c8c8d0; }
  td { padding: 8px 6px; border-bottom: 1px solid #e6e6ec; vertical-align: top; }
  .num { text-align: right; white-space: nowrap; }
  tfoot td { font-weight: 800; font-size: 13px; border-bottom: 0; border-top: 1px solid #c8c8d0; }
  .foot { margin-top: 28px; }
  .brand { text-align:center; color:#6e6e78; font-weight: 700; margin-top: 10px; }
  </style></head><body>
  <div class="top"><h1>${esc(inv.title)}</h1><div class="kind">${esc(inv.kind.toUpperCase())}</div></div>
  ${inv.issued ? `<p class="issued">${esc(inv.issued)}</p>` : ""}
  <p class="to">${esc(inv.to)}</p>
  <hr/>
  <table>
    <thead><tr><th style="width:36px">No</th><th class="num" style="width:110px">Amount</th><th style="width:100px">Date</th><th>Description</th></tr></thead>
    <tbody>${rows}</tbody>
    <tfoot><tr><td></td><td class="num">${esc(amount(inv.total))}</td><td></td><td>${inv.total < 0 ? "Total (paid in advance)" : "Total"}</td></tr></tfoot>
  </table>
  <div class="foot"><hr/><div class="brand">${esc(inv.footer)}</div></div>
  </body></html>`;
}

/** Makes the PDF and opens the share sheet with it. */
export function shareInvoice(inv: PartyInvoice, money: (n: number) => string, date: (key: string) => string, title: string) {
  return shareHtmlAsPdf(invoiceHtml(inv, money, date), inv.fileName, title);
}
