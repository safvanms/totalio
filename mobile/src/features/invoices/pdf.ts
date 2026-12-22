import { API_URL } from "~/lib/config";
import { esc, shareHtmlAsPdf } from "~/features/data/files";
import type { InvoicePage } from "@/lib/tax-invoice";

/*
 * The tax invoice on the phone: the same page as the website's
 * (src/lib/tax-invoice-pdf.ts, sketched in src/lib/tax-invoice.ts), drawn as
 * HTML by the phone's print engine on an A4 page, then handed to the share
 * sheet (Save to Files, Drive, WhatsApp…).
 */

const A4 = { width: 595, height: 842 };

/** A drawn Totalio mark, used when the real logo can't be fetched (offline). */
const MARK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="17" height="17"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6366f1"/><stop offset="1" stop-color="#7c3aed"/></linearGradient></defs><rect width="64" height="64" rx="14" fill="url(#g)"/><g fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" transform="translate(14 14) scale(1.5)"><path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/></g></svg>`;

let brandOnce: Promise<string | null> | null = null;
/** The Totalio logo from the website, as a data: URL (null offline). */
function loadBrand(): Promise<string | null> {
  brandOnce ??= fetch(`${API_URL}/brand/logo-128.png`)
    .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
    .then(
      (b) =>
        new Promise<string>((resolve, reject) => {
          const fr = new FileReader();
          fr.onload = () => resolve(String(fr.result));
          fr.onerror = () => reject(new Error("read"));
          fr.readAsDataURL(b);
        }),
    )
    .catch(() => {
      brandOnce = null;
      return null;
    });
  return brandOnce;
}

export function invoiceHtml(p: InvoicePage, money: (n: number) => string, date: (key: string) => string, brand: string | null) {
  const amt = (n: number) => esc(`${n < 0 ? "-" : ""}${money(Math.abs(n))}`);
  const s = p.seller;
  const c = p.customer;
  const t = p.totals;
  const qty = (n: number) => String(Number(n.toFixed(3)));
  const kv = (k: string, v: string) => (v ? `<div>${esc(k)}: <b>${esc(v)}</b></div>` : "");
  const head = ["#", "Item Name", "HSN/ SAC", "Quantity", "Unit", "Price/ Unit", ...(t.hasTax ? ["GST"] : []), "Amount"];
  const num = new Set(t.hasTax ? [3, 5, 6, 7] : [3, 5, 6]);
  // The same column widths as the website's PDF (points; the item name takes the rest).
  const widths = t.hasTax ? [22, 0, 55, 46, 38, 70, 66, 80] : [22, 0, 62, 56, 46, 78, 86];
  const rows = t.lines
    .map((l) => {
      const cells = [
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
      const v = i === 1 ? "Total" : i === 3 ? qty(t.qty) : t.hasTax && i === 6 ? amt(t.taxes.reduce((n, x) => n + x.amount, 0)) : i === head.length - 1 ? amt(t.total) : "";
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
  .seller img.logo { width: 96px; max-height: 60px; object-fit: contain; }
  .seller .name { font-size: 14px; font-weight: 700; margin-bottom: 3px; }
  .seller .addr { white-space: pre-line; margin-bottom: 3px; }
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
  .stamp small { display: block; font-size: 7px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 112px; }
  .foot { display: flex; justify-content: space-between; align-items: center; margin-top: 14px; }
  .foot .l { color: #6e6e76; font-weight: 700; font-size: 9px; }
  .foot .brand { display: flex; align-items: center; gap: 5px; font-weight: 700; font-size: 11px; }
  .foot .brand img { width: 17px; height: 17px; border-radius: 4px; }
  </style></head><body><div class="sheet">
  <h1>${esc(p.title)}</h1>
  <div class="box seller">
    ${s.logo ? `<img class="logo" src="${s.logo}"/>` : ""}
    <div style="flex:1">
      <div class="name">${esc(s.name)}</div>
      ${s.address ? `<div class="addr">${esc(s.address)}</div>` : ""}
      <div class="grid2">${kv("Phone", s.phone)}${kv("Email", s.email)}${kv("GSTIN", s.gstin)}${kv("State", s.state)}</div>
    </div>
  </div>
  <div class="box bill">
    <div><div class="hd">Bill To:</div><div class="bd">
      <div class="cname">${esc(c.name)}</div>
      ${c.address ? `<div class="addr" style="white-space:pre-line">${esc(c.address)}</div>` : ""}
      ${kv("Contact No", c.phone)}${kv("GSTIN", c.gstin)}${kv("State", c.stateLabel)}
    </div></div>
    <div><div class="hd">Invoice Details:</div><div class="bd">
      ${kv("No", p.number)}${kv("Date", date(p.date))}${kv("Place of Supply", c.stateLabel)}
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
      ${sum("Sub Total", amt(t.subTotal))}
      ${t.taxes.map((x) => sum(x.label, amt(x.amount))).join("")}
      ${sum("Total", amt(t.total), true)}
      <tr><td class="hd" colspan="3">Invoice Amount In Words :</td></tr>
      <tr><td colspan="3">${esc(p.words)}</td></tr>
      ${sum("Received", amt(t.received))}
      ${sum("Balance", amt(t.balance), true)}
    </table></div>
  </div>
  <div class="box sign">
    <div class="hd">For ${esc(s.name)}:</div>
    <div class="bd">${
      s.signature
        ? `<img src="${s.signature}"/>`
        : `<div class="stamp"><svg viewBox="0 0 20 20" width="18" height="18"><circle cx="10" cy="10" r="8.5" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M6.2 10.2l2.6 2.6 5-5.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg><div><b>Digitally generated</b><small>${esc(s.name || "Totalio")} · ${esc(date(p.date))}</small></div></div>`
    }<span>Authorized Signatory</span></div>
  </div>
  <div class="foot">
    <span class="l">${esc(p.footer.left)}</span>
    <span class="brand">${brand ? `<img src="${brand}"/>` : MARK_SVG}Totalio</span>
  </div>
  </div></body></html>`;
}

/**
 * Makes the PDF and opens the share sheet with it.
 * @param money formats with the usual decimals, e.g. ₹10,500.00
 */
export async function shareTaxInvoice(p: InvoicePage, money: (n: number) => string, date: (key: string) => string) {
  const brand = await loadBrand();
  return shareHtmlAsPdf(invoiceHtml(p, money, date, brand), p.fileName, `Save invoice ${p.number}`, A4);
}
