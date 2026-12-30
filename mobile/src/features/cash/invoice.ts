import { esc, shareHtmlAsPdf } from "~/features/data/files";
import type { PartyInvoice } from "@/lib/party-invoice";

/*
 * The Credit Book invoice on the phone: the same page as the website's
 * (src/lib/party-invoice-pdf.ts, laid out in src/lib/party-invoice.ts), drawn
 * as HTML by the phone's print engine on an A4 page, then handed to the share
 * sheet (Save to Files, Drive, WhatsApp…).
 */

/** A4 in points: the page the HTML is printed on. */
const A4 = { width: 595, height: 842 };

function invoiceHtml(inv: PartyInvoice, money: (n: number) => string, date: (key: string) => string) {
  const amount = (n: number) => `${n < 0 ? "-" : ""}${money(Math.abs(n))}`;
  const c = inv.company;
  const contact = (
    [
      ["Phone", c.phone],
      ["Email", c.email],
      ["Billed by", c.biller],
    ] as const
  )
    .filter(([, v]) => v)
    .map(([k, v]) => `<tr><td class="k">${k}</td><td class="c">:</td><td>${esc(v)}</td></tr>`)
    .join("");
  const rows = inv.rows
    .map((r) => `<tr><td>${r.no}</td><td class="desc">${esc(r.description)}</td><td>${esc(date(r.date))}</td><td class="num">${esc(amount(r.amount))}</td></tr>`)
    .join("");
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><style>
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; }
  body { font-family: -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif; color: #111; font-size: 11px; }
  .sheet { min-height: ${A4.height - 2}px; padding: 48px 48px 36px; display: flex; flex-direction: column; }
  .row { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; }
  h1 { font-size: 22px; font-weight: 700; margin: 0; }
  .kind { font-size: 22px; font-weight: 700; }
  .info { margin-top: 14px; }
  .info .left { max-width: 52%; line-height: 1.55; }
  .addr { white-space: pre-line; }
  table.kv { border-collapse: collapse; }
  table.kv td { padding: 0; line-height: 1.55; vertical-align: top; }
  table.kv .k { padding-right: 8px; white-space: nowrap; }
  table.kv .c { padding-right: 8px; }
  table.kv .v { text-align: right; padding-left: 24px; white-space: nowrap; }
  .customer { margin-top: 22px; }
  table.items { width: 100%; border-collapse: collapse; margin-top: 16px; }
  table.items th { text-align: left; font-size: 12px; font-weight: 700; padding: 8px 0; border-top: 1px solid #111; border-bottom: 1px solid #111; }
  table.items td { padding: 6px 0; vertical-align: top; }
  table.items tbody tr:first-child td { padding-top: 16px; }
  table.items .num { text-align: right; white-space: nowrap; }
  .desc { padding-right: 12px !important; }
  .grow { flex: 1; }
  .total { text-align: right; font-size: 13px; font-weight: 700; margin-top: 24px; }
  hr { border: 0; border-top: 1px solid #111; margin: 12px 0 0; }
  .note { text-align: center; font-size: 9.5px; margin-top: 16px; }
  .thanks { text-align: center; font-weight: 700; margin-top: 4px; }
  .brand { text-align: center; color: #96969b; font-weight: 700; font-size: 10.5px; margin-top: 16px; }
  </style></head><body><div class="sheet">
  <div class="row"><h1>${esc(c.name)}</h1><div class="kind">${esc(inv.kind)}</div></div>
  <div class="row info">
    <div class="left">
      ${c.address ? `<div class="addr">${esc(c.address)}</div>` : ""}
      <table class="kv">${contact}</table>
    </div>
    <table class="kv">
      <tr><td class="k">Date</td><td class="c">:</td><td class="v">${esc(date(inv.date))}</td></tr>
      <tr><td class="k">${esc(inv.kind)} Number</td><td class="c">:</td><td class="v">${esc(inv.number)}</td></tr>
    </table>
  </div>
  <div class="row customer">
    <table class="kv"><tr><td class="k">Customer Name</td><td class="c">:</td><td>${esc(inv.customer.name)}</td></tr></table>
    ${inv.customer.phone ? `<table class="kv"><tr><td class="k">Number :</td><td class="v">${esc(inv.customer.phone)}</td></tr></table>` : ""}
  </div>
  <table class="items">
    <thead><tr><th style="width:70px">Sl No</th><th>Description</th><th style="width:100px">Date</th><th class="num" style="width:90px">Amount</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="grow"></div>
  <div class="total">${esc(inv.totalLabel)} :&nbsp;&nbsp; ${esc(amount(Math.abs(inv.total)))}</div>
  <hr/>
  <div class="note">${esc(inv.footer.note)}</div>
  <div class="thanks">${esc(inv.footer.thanks)}</div>
  <div class="brand">${esc(inv.footer.brand)}</div>
  </div></body></html>`;
}

/**
 * Makes the PDF and opens the share sheet with it.
 * @param money formats with the usual decimals, e.g. ₹300.00
 */
export function shareInvoice(inv: PartyInvoice, money: (n: number) => string, date: (key: string) => string, title: string) {
  return shareHtmlAsPdf(invoiceHtml(inv, money, date), inv.fileName, title, A4);
}
