import { SITE } from "@/lib/site";
import { cleanAnnouncement, firstName } from "@/lib/announcement";

/*
 * The "Welcome aboard" email for people who took a subscription (Admin → Email →
 * "Subscription welcome"). The admin edits the message; the layout adds the header
 * ("Subscription activated", "Welcome aboard!"), the greeting, a card with the person's
 * own plan, amount, dates and transaction id, the button and the sign-off.
 *
 * The message can use {{customer_name}}, {{plan_name}}, {{amount}}, {{subscription_date}},
 * {{expiry_date}} and {{transaction_id}}; {{subscription_details}} and {{get_started_button}}
 * place the card and the button (otherwise they follow the message).
 *
 * Shared by the server (the real email) and the admin preview, so both match.
 */

export interface SubscriptionDetails {
  planName: string;
  amount: string;
  subscriptionDate: string;
  expiryDate: string;
  transactionId: string;
}

const LOGO_URL = `${SITE.url}/icons/icon-192.png`;
const BRAND = "#5b4bf0";
const site = SITE.url.replace(/^https?:\/\//, "");

/** Shown in the preview and the test email when there's no real payment to show. */
export const SAMPLE_DETAILS: SubscriptionDetails = {
  planName: "General plan",
  amount: "₹199.00",
  subscriptionDate: "30 Dec 2026",
  expiryDate: "30 Dec 2027",
  transactionId: "pay_SAMPLE1234567",
};

export const SUBSCRIPTION_SUBJECT = "Welcome to Totalio! Your subscription is active 🎉";

export const SUBSCRIPTION_MESSAGE = `Welcome to Totalio! 🎉

Congratulations on becoming a valued member of the Totalio community!

We're delighted to have you with us. Thank you for choosing Totalio and placing your trust in us to be part of your financial journey.

Your subscription is now successfully activated, and you're all set to experience a smarter, simpler way to manage your finances.

With Totalio, you can:
• Track your income and expenses effortlessly.
• Plan budgets and build better saving habits.
• Stay on top of your financial activities.
• Manage your money with greater clarity and confidence.

We believe managing money should be simple, transparent and stress-free. Our goal is to help you make better financial decisions, one step at a time.

Your trust means a lot to us. We're continuously working to make Totalio better, and we're glad to have you as part of that journey.

{{subscription_details}}

Ready to take control of your finances?

{{get_started_button}}

If you ever need assistance, our support team is always happy to help. Reach us at ${SITE.email}.

Thank you for being with us. Here's to smarter financial management!`;

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const DETAILS_TOKEN = "{{subscription_details}}";
const BUTTON_TOKEN = "{{get_started_button}}";

function fill(text: string, name: string, d: SubscriptionDetails): string {
  const values: Record<string, string> = {
    customer_name: name,
    plan_name: d.planName,
    amount: d.amount,
    subscription_date: d.subscriptionDate,
    expiry_date: d.expiryDate,
    transaction_id: d.transactionId,
  };
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (all, key: string) => values[key] ?? all);
}

const ROWS = (d: SubscriptionDetails): [string, string][] => [
  ["Plan", d.planName],
  ["Amount paid", d.amount],
  ["Subscription date", d.subscriptionDate],
  ["Valid until", d.expiryDate],
  ["Transaction ID", d.transactionId],
];

function detailsCard(d: SubscriptionDetails): string {
  const rows = ROWS(d)
    .map(
      ([k, v], i) =>
        `<tr><td style="padding:9px 0;${i ? "border-top:1px solid #e9e6fb;" : ""}font-size:14px;color:#6b7186">${k}</td><td align="right" style="padding:9px 0;${i ? "border-top:1px solid #e9e6fb;" : ""}font-size:14px;font-weight:600;color:#1f2433;${k === "Transaction ID" ? "font-family:ui-monospace,Menlo,Consolas,monospace;font-size:13px;word-break:break-all;" : ""}">${escapeHtml(v)}</td></tr>`,
    )
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 22px;background:#f6f4ff;border-radius:14px"><tr><td style="padding:18px 20px 10px">
<p style="margin:0 0 6px;font-size:16px;font-weight:700;color:#1f2433">Your subscription details</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>
</td></tr></table>`;
}

const button = () =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 22px"><tr><td align="center" style="background:${BRAND};border-radius:14px">
<a href="${SITE.url}" style="display:block;padding:16px 20px;color:#ffffff;text-decoration:none;text-align:center">
<span style="display:block;font-size:17px;font-weight:700">Get Started with ${SITE.name}</span>
<span style="display:block;margin-top:4px;font-size:13px;color:#e4e0ff">Your finances, all in one place.</span>
</a></td></tr></table>`;

/** Paragraphs, with runs of "•", "*" or "-" lines as a list and links made clickable. */
function paragraphsHtml(text: string): string {
  const link = (s: string) => s.replace(/(https?:\/\/[^\s<]+)/g, `<a href="$1" style="color:${BRAND}">$1</a>`);
  return text
    .split(/\n{2,}/)
    .map((block) => {
      const lines = block.split("\n");
      const out: string[] = [];
      let list: string[] = [];
      const flush = () => {
        if (list.length) out.push(`<ul style="margin:0 0 14px;padding-left:20px">${list.map((l) => `<li style="margin:0 0 6px">${link(escapeHtml(l))}</li>`).join("")}</ul>`);
        list = [];
      };
      let para: string[] = [];
      const flushPara = () => {
        if (para.length) out.push(`<p style="margin:0 0 14px">${para.map((l) => link(escapeHtml(l))).join("<br>")}</p>`);
        para = [];
      };
      for (const l of lines) {
        const m = /^\s*[•*\-]\s+(.*)$/.exec(l);
        if (m) {
          flushPara();
          list.push(m[1]);
        } else {
          flush();
          para.push(l);
        }
      }
      flushPara();
      flush();
      return out.join("");
    })
    .join("");
}

/** The email for one person. */
export function subscriptionEmail(opts: { name: string; subject: string; message: string; details: SubscriptionDetails }) {
  const first = firstName(opts.name);
  const d = opts.details;
  const message = fill(cleanAnnouncement(opts.message), opts.name.trim() || "there", d);
  const hasCard = message.includes(DETAILS_TOKEN);
  const hasButton = message.includes(BUTTON_TOKEN);

  // HTML: split at the tokens so the card and button sit where the admin put them.
  const html = message
    .split(new RegExp(`(${DETAILS_TOKEN.replace(/[{}]/g, "\\$&")}|${BUTTON_TOKEN.replace(/[{}]/g, "\\$&")})`))
    .map((part) => (part === DETAILS_TOKEN ? detailsCard(d) : part === BUTTON_TOKEN ? button() : paragraphsHtml(part.trim())))
    .join("");

  const detailsText = `Your subscription details\n${ROWS(d)
    .map(([k, v]) => `• ${k}: ${v}`)
    .join("\n")}`;
  const textBody = message.replace(DETAILS_TOKEN, detailsText).replace(BUTTON_TOKEN, `Get Started with ${SITE.name}: ${SITE.url}`);

  return {
    subject: fill(opts.subject, opts.name.trim() || "there", d),
    text: `Hi ${first},\n\n${textBody}${hasCard ? "" : `\n\n${detailsText}`}${hasButton ? "" : `\n\nGet Started with ${SITE.name}: ${SITE.url}`}\n\nWarm regards,\nTeam ${SITE.name}\nYour Money Only Yours.\n\n${site}`,
    html: `<!doctype html>
<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"></head>
<body style="margin:0;padding:0;background:#f4f5fa;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#1f2433">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5fa;padding:28px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background:#ffffff;border-radius:18px;border:1px solid #e6e8f0;overflow:hidden">
<tr><td align="center" style="background:#f3f1ff;padding:30px 28px 26px">
<img src="${LOGO_URL}" width="60" height="60" alt="${SITE.name}" style="display:block;margin:0 auto;width:60px;height:60px;border:0;border-radius:16px">
<p style="margin:12px 0 0;font-size:24px;font-weight:800;letter-spacing:-0.3px;color:#1f2433">Total<span style="color:${BRAND}">io</span></p>
<p style="margin:16px 0 0"><span style="display:inline-block;padding:6px 14px;border-radius:999px;background:#dcf5e7;color:#16803c;font-size:13px;font-weight:600;letter-spacing:0.3px">Subscription Activated</span></p>
<h1 style="margin:16px 0 0;font-size:28px;line-height:1.2;font-weight:800;color:#1c1740">Welcome aboard! 🎉</h1>
<p style="margin:10px 0 0;font-size:15px;line-height:1.5;color:#5d6478">Your journey towards smarter financial management starts here.</p>
</td></tr>
<tr><td style="padding:26px 28px 6px;font-size:15px;line-height:1.65;color:#2b3042">
<p style="margin:0 0 14px;font-size:18px;font-weight:700;color:#1c1740">Hi ${escapeHtml(first)},</p>
${html}${hasCard ? "" : detailsCard(d)}${hasButton ? "" : button()}
<p style="margin:6px 0 0">Warm regards,<br><strong>Team ${SITE.name}</strong></p>
</td></tr>
<tr><td align="center" style="padding:22px 28px 26px">
<div style="border-top:1px solid #eceef4;padding-top:20px">
<p style="margin:0;font-size:20px;font-weight:800;color:#1f2433">Total<span style="color:${BRAND}">io</span></p>
<p style="margin:4px 0 0;font-size:13px;color:#6b7186">Your Money Only Yours.</p>
<p style="margin:8px 0 0;font-size:13px"><a href="${SITE.url}" style="color:${BRAND};text-decoration:none">${site}</a></p>
</div>
</td></tr>
</table>
<p style="margin:16px 0 0;font-size:12px;color:#8a90a2;max-width:580px">You're receiving this because you subscribed to ${SITE.name}. Questions? Just reply to this email.</p>
</td></tr></table>
</body></html>`,
  };
}
