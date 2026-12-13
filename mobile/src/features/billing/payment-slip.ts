import type { PaymentRow } from "@/lib/billing";
import { SITE } from "@/lib/site";
import { esc, pdfPage, shareHtmlAsPdf } from "~/features/data/files";

/* The website's payment slip (lib/payment-slip.ts), as a PDF made on the phone. */

const fmt = (iso: string | null, time = false) =>
  iso
    ? new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", ...(time ? { hour: "2-digit", minute: "2-digit", hour12: true } : {}) })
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

const amountText = (minor: number, currency: string) =>
  `${currency} ${(minor / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export async function sharePaymentSlip(p: PaymentRow, customer: { name: string; email: string }) {
  const receiptNo = `TIO-${(p.paymentId ?? p.id).replace(/^pay_/, "").toUpperCase()}`;
  const amount = amountText(p.amount, p.currency);
  const plan = p.planName ? `${p.planName} plan` : "Totalio plan";
  const from = [SITE.owner, ...SITE.address.split("\n").map((l) => l.trim()).filter(Boolean), SITE.email];
  const to = [customer.name || customer.email, customer.email].filter((v, i, a) => v && a.indexOf(v) === i);
  const details: [string, string][] = [
    ["Receipt number", receiptNo],
    ["Status", "Paid"],
    ["Payment date", fmt(p.paidAt, true)],
    ["Plan", plan],
    ["Access valid from", fmt(p.periodStart)],
    ["Access valid until", fmt(p.periodEnd)],
    ["Amount", amount],
    ["Currency", p.currency],
    ["Payment gateway", "Razorpay"],
    ["Payment method", p.method ? (METHODS[p.method] ?? p.method) : "-"],
    ["Razorpay order ID", p.orderId ?? "-"],
    ["Razorpay payment ID", p.paymentId ?? "-"],
    ["Customer", to.join(" / ")],
  ];
  const body = `
  <p class="sub">${esc(receiptNo)} - ${esc(SITE.url.replace(/^https?:\/\//, ""))}</p>
  <table style="margin-top:16px"><tr>
    <td style="width:50%;border:none;background:none"><div class="muted">FROM</div>${from.map((l, i) => (i ? esc(l) : `<b>${esc(l)}</b>`)).join("<br/>")}</td>
    <td style="border:none;background:none"><div class="muted">BILLED TO</div>${to.map((l, i) => (i ? esc(l) : `<b>${esc(l)}</b>`)).join("<br/>")}</td>
  </tr></table>
  <div style="margin:16px 0;border:1px solid #10b981;background:#ecfdf5;border-radius:6px;padding:12px 16px;display:flex;justify-content:space-between;align-items:center;color:#065f46">
    <div><b>PAID</b><br/>on ${esc(fmt(p.paidAt, true))}</div><div style="font-size:20px;font-weight:700">${esc(amount)}</div>
  </div>
  <table><thead><tr><th>Description</th><th>Access period</th><th class="num">Amount</th></tr></thead>
  <tbody><tr><td>${esc(`${SITE.name} - ${plan}`)}</td><td>${esc(`${fmt(p.periodStart)} to ${fmt(p.periodEnd)}`)}</td><td class="num">${esc(amount)}</td></tr></tbody>
  <tfoot><tr><td></td><td>Total paid</td><td class="num">${esc(amount)}</td></tr></tfoot></table>
  <h2>Payment details</h2>
  <table>${details.map(([k, v]) => `<tr><td class="muted" style="width:160px;background:none">${esc(k)}</td><td style="background:none">${esc(v)}</td></tr>`).join("")}</table>
  <p class="muted" style="margin-top:20px">One-time payment with no auto-renewal. Payments are non-refundable as per our Refund &amp; Cancellation Policy.<br/>
  This is a computer-generated receipt and does not need a signature. Questions? Write to ${esc(SITE.email)}.</p>
  <p class="muted">Generated ${esc(fmt(new Date().toISOString(), true))}</p>`;
  await shareHtmlAsPdf(pdfPage("Payment receipt", body), `totalio-receipt-${receiptNo}`, "Payment slip");
}
