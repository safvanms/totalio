import { esc, PDF_FOOTER_CSS, pdfFooter, shareHtmlAsPdf } from "~/features/data/files";
import type { InvoicePage } from "@/lib/tax-invoice";

/*
 * The tax invoice (or bill) on the phone: the same page as the website's
 * (src/lib/tax-invoice-pdf.ts, sketched in src/lib/tax-invoice.ts), drawn as
 * HTML by the phone's print engine on an A4 page, then handed to the share
 * sheet (Save to Files, Drive, WhatsApp…).
 */

const A4 = { width: 595, height: 842 };

export function invoiceHtml(p: InvoicePage, money: (n: number) => string, date: (key: string) => string) {
  const amt = (n: number) => esc(`${n < 0 ? "-" : ""}${money(Math.abs(n))}`);
  const s = p.seller;
  const c = p.customer;
  const t = p.totals;
  const qty = (n: number) => String(Number(n.toFixed(3)));
  const bill = p.kind === "bill";
  const kv = (k: string, v: string) => (v ? `<div>${esc(k)}: <b>${esc(v)}</b></div>` : "");
  const extra = (fields: { label: string; value: string }[]) => fields.map((f) => `<div class="xf">${esc(f.label)}: <b>${esc(f.value)}</b></div>`).join("");
  const head = bill ? ["Sl No", "Item", "Quantity", "Price", "Total"] : ["#", "Item Name", "HSN/ SAC", "Quantity", "Unit", "Price/ Unit", ...(t.hasTax ? ["GST"] : []), "Amount"];
  const num = new Set(bill ? [2, 3, 4] : t.hasTax ? [3, 5, 6, 7] : [3, 5, 6]);
  const QTY = bill ? 2 : 3;
  // The same column widths as the website's PDF (points; the item name takes the rest).
  const widths = bill ? [40, 0, 64, 96, 104] : t.hasTax ? [22, 0, 55, 46, 38, 70, 66, 80] : [22, 0, 62, 56, 46, 78, 86];
  const rows = t.lines
    .map((l) => {
      const cells = bill ? [String(l.no), esc(l.name), qty(l.qty), amt(l.price), amt(l.amount)] : [
        String(l.no),
        esc(l.name),
        esc(l.hsn),
        qty(l.qty),
        esc(l.unit),
        amt(l.price),
        ...(t.hasTax ? [l.gst > 0 ? `${amt(l.tax)}<br/>(${Number(l.gst.toFixed(2))}%)` : "—"] : []),
        amt(l.amount),
      ];
      return `<tr>${cells.map((v, i) => `<td class="${num.has(i) ? "r" : ""}">${v}</td>`).join("")}</tr>`;
    })
    .join("");
  const filler = `<tr class="fill">${head.map(() => "<td></td>").join("")}</tr>`;
  const totalRow = head
    .map((_, i) => {
      const v = i === 1 ? "Total" : i === QTY ? qty(t.qty) : !bill && t.hasTax && i === 6 ? amt(t.taxes.reduce((n, x) => n + x.amount, 0)) : i === head.length - 1 ? amt(t.total) : "";
      return `<td class="${num.has(i) ? "r" : ""}">${v}</td>`;
    })
    .join("");
  const sum = (k: string, v: string, bold = false) => `<tr class="${bold ? "b" : ""}"><td>${esc(k)}</td><td class="c">:</td><td class="r">${v}</td></tr>`;

  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><style>
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; }
  body { font-family: -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif; color: #141418; font-size: 9px; }
  .sheet { height: ${A4.height}px; padding: 34px 30px 18px; display: flex; flex-direction: column; }
  h1 { text-align: center; font-size: 15px; margin: 0 0 10px; }
  .box { border: 0.8px solid #3c3c42; }
  .seller { display: flex; gap: 14px; padding: 12px; }
  .seller img.logo { width: auto; height: auto; max-width: 96px; max-height: 60px; align-self: flex-start; }
  .seller .name { font-size: 14px; font-weight: 700; margin-bottom: 3px; }
  .seller .addr { white-space: pre-line; margin-bottom: 3px; }
  .xf { overflow-wrap: anywhere; }
  .seller .xf { margin-top: 1px; }
  .grid2 { display: grid; grid-template-columns: 1fr 1fr; column-gap: 10px; row-gap: 1px; }
  .bill { display: grid; grid-template-columns: 52% 48%; border-top: 0; }
  .bill > div { padding: 0; }
  .bill > div + div { border-left: 0.8px solid #3c3c42; }
  .bill .hd { background: #eeeef1; font-weight: 700; padding: 3px 6px; border-bottom: 0.8px solid #3c3c42; }
  .bill .bd { padding: 5px 6px 6px; line-height: 1.45; }
  .bill .cname { font-size: 9.5px; font-weight: 700; }
  .items { flex: 1; display: flex; flex-direction: column; min-height: 0; }
  table { width: 100%; border-collapse: collapse; }
  table.it { height: 100%; table-layout: fixed; }
  table.it td { overflow-wrap: anywhere; }
  table.it th, table.it td { border: 0.8px solid #3c3c42; padding: 4px; vertical-align: top; text-align: left; }
  table.it th { background: #eeeef1; font-weight: 700; }
  table.it tr.fill td { height: 100%; border-top: 0; border-bottom: 0; }
  table.it tr.tot td { font-weight: 700; }
  table.it tr.fill + tr.tot td { border-top: 0.8px solid #3c3c42; }
  .r { text-align: right !important; }
  .c { text-align: center; width: 14px; }
  .bottom { display: grid; grid-template-columns: 52% 48%; border-top: 0; }
  .bottom .notes { padding: 6px; }
  .bottom .notes p { color: #6e6e76; margin: 3px 0 0; white-space: pre-line; }
  .bottom .sums { border-left: 0.8px solid #3c3c42; }
  .sums td { padding: 3.5px 6px; border-bottom: 0.8px solid #3c3c42; }
  .sums tr:last-child td { border-bottom: 0; }
  .sums tr.b td { font-weight: 700; }
  .sums td.hd { background: #eeeef1; font-weight: 700; }
  .sign { margin: 12px 0 0 52%; }
  .sign .hd { background: #eeeef1; font-weight: 700; padding: 3px 6px; border-bottom: 0.8px solid #3c3c42; }
  .sign .bd { height: 64px; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; padding-bottom: 6px; }
  .sign .bd img { max-width: 140px; max-height: 36px; object-fit: contain; margin-bottom: 4px; }
  .stamp { display: flex; align-items: center; gap: 7px; width: 150px; height: 32px; padding: 0 8px; margin-bottom: 6px; border: 1px solid #15704a; border-radius: 5px; color: #15704a; }
  .stamp b { display: block; font-size: 9px; }
  .stamp > div { min-width: 0; }
  .stamp small { display: flex; font-size: 7px; white-space: nowrap; max-width: 112px; }
  .stamp small .who { overflow: hidden; text-overflow: ellipsis; min-width: 0; }
  .stamp small .when { flex-shrink: 0; }
  ${PDF_FOOTER_CSS}
  .pdf-foot { margin-top: 14px; }
  </style></head><body><div class="sheet">
  <h1>${esc(p.title)}</h1>
  <div class="box seller">
    ${s.logo ? `<img class="logo" src="${s.logo}"/>` : ""}
    <div style="flex:1">
      <div class="name">${esc(s.name)}</div>
      ${s.address ? `<div class="addr">${esc(s.address)}</div>` : ""}
      <div class="grid2">${kv("Phone", s.phone)}${kv("Email", s.email)}${bill ? kv("GSTIN", s.gstin) : `<div>GSTIN: <b>${esc(s.gstin)}</b></div>`}${kv("State", s.state)}</div>
      ${extra(s.fields)}
    </div>
  </div>
  <div class="box bill">
    <div><div class="hd">Bill To:</div><div class="bd">
      <div class="cname">${esc(c.name)}</div>
      ${c.address ? `<div class="addr" style="white-space:pre-line">${esc(c.address)}</div>` : ""}
      ${kv("Contact No", c.phone)}${kv("GSTIN", c.gstin)}${kv("State", c.stateLabel)}${extra(c.fields)}
    </div></div>
    <div><div class="hd">${bill ? "Bill Details:" : "Invoice Details:"}</div><div class="bd">
      ${kv("No", p.number)}${kv("Date", date(p.date))}${bill ? "" : kv("Place of Supply", c.stateLabel)}
    </div></div>
  </div>
  <div class="items">
    <table class="it">
      <colgroup>${widths.map((w) => (w ? `<col style="width:${w}px"/>` : "<col/>")).join("")}</colgroup>
      <thead><tr>${head.map((h, i) => `<th class="${num.has(i) ? "r" : ""}">${esc(h)}</th>`).join("")}</tr></thead>
      <tbody>${rows}${filler}<tr class="tot">${totalRow}</tr></tbody>
    </table>
  </div>
  <div class="box bottom">
    <div class="notes">${p.notes ? `<b>Notes:</b><p>${esc(p.notes)}</p>` : ""}</div>
    <div class="sums"><table>
      ${bill ? `${sum("Total", amt(t.total))}${t.received > 0 ? sum("Advance Paid", `- ${amt(t.received)}`) : ""}${sum("Grand Total", amt(t.balance), true)}<tr><td class="hd" colspan="3">Amount In Words :</td></tr><tr><td colspan="3">${esc(p.words)}</td></tr>` : `
      ${sum("Sub Total", amt(t.subTotal))}
      ${t.taxes.map((x) => sum(x.label, amt(x.amount))).join("")}
      ${sum("Total", amt(t.total), true)}
      <tr><td class="hd" colspan="3">Invoice Amount In Words :</td></tr>
      <tr><td colspan="3">${esc(p.words)}</td></tr>
      ${sum("Received", amt(t.received))}
      ${sum("Balance", amt(t.balance), true)}`}
    </table></div>
  </div>
  <div class="box sign">
    <div class="hd">For ${esc(s.name)}:</div>
    <div class="bd">${
      s.signature
        ? `<img src="${s.signature}"/>`
        : `<div class="stamp"><svg viewBox="0 0 20 20" width="19" height="19" style="flex-shrink:0"><circle cx="10" cy="10" r="9" fill="currentColor"/><path d="M5.8 10.3l2.9 2.9 5.6-6" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg><div><b>Digitally Signed</b><small><span class="who">${esc(s.name || "Totalio")}</span><span class="when">&nbsp;· ${esc(date(p.date))}</span></small></div></div>`
    }<span>Authorized Signatory</span></div>
  </div>
  ${pdfFooter(p.footer.left)}
  </div></body></html>`;
}

/**
 * The same page the PDF prints, for the in-app preview: scaled to the screen's width (pinch to zoom),
 * on a grey backdrop like a sheet of paper.
 */
export async function invoicePreviewHtml(p: InvoicePage, money: (n: number) => string, date: (key: string) => string) {
  return invoiceHtml(p, money, date)
    .replace('<meta charset="utf-8"/>', `<meta charset="utf-8"/><meta name="viewport" content="width=${A4.width + 24}, user-scalable=yes"/>`)
    .replace("</style>", `html { background: #e4e4e8; } body { padding: 12px; } .sheet { background: #fff; box-shadow: 0 1px 6px rgba(0,0,0,.18); }</style>`);
}

/**
 * Makes the PDF and opens the share sheet with it.
 * @param money formats with the usual decimals, e.g. ₹10,500.00
 */
export async function shareTaxInvoice(p: InvoicePage, money: (n: number) => string, date: (key: string) => string) {
  return shareHtmlAsPdf(invoiceHtml(p, money, date), p.fileName, `Save ${p.kind === "bill" ? "bill" : "invoice"} ${p.number}`, A4);
}
