import "server-only";
import { SITE } from "@/lib/site";

/** The Totalio logo for emails: a public PNG on the live site (mail apps don't show SVG or attached app images). */
export const EMAIL_LOGO_URL = `${SITE.url}/icons/icon-192.png`;

/*
 * Transactional email through Resend (https://resend.com), via its HTTP API.
 *   RESEND_API_KEY  – API key
 *   EMAIL_FROM      – sender, e.g. "Totalio <no-reply@your-domain.com>" (domain verified in Resend);
 *                     a bare address gets "Totalio" added as its name
 * In development without a key, emails are printed to the server console instead.
 */

function env(name: string): string {
  const raw = (process.env[name] ?? "").trim();
  const m = /^(["'])([\s\S]*)\1$/.exec(raw);
  return m ? m[2] : raw;
}

/**
 * A sender with "Totalio" as its display name. A bare address ("support@totalio.in")
 * would show in the inbox as "support", so it gets the name added.
 */
export function senderAddress(raw: string): string {
  const v = raw.trim();
  if (!v) return `${SITE.name} <${SITE.email}>`;
  return v.includes("<") ? v : `${SITE.name} <${v}>`;
}

export function emailConfigured(): boolean {
  return !!env("RESEND_API_KEY");
}

/** Email features can be offered: a real provider, or the console in development. */
export function emailAvailable(): boolean {
  return emailConfigured() || process.env.NODE_ENV !== "production";
}

export interface Email {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export async function sendEmail(message: Email): Promise<void> {
  if (!emailConfigured()) {
    if (process.env.NODE_ENV === "production") throw new Error("Email isn't configured (RESEND_API_KEY).");
    console.log(`\n✉️  [dev email] to ${message.to}: ${message.subject}\n${message.text}\n`);
    return;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: senderAddress(env("EMAIL_FROM")),
      to: [message.to],
      subject: message.subject,
      html: message.html,
      text: message.text,
    }),
    cache: "no-store",
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    console.error(`[email] Resend rejected "${message.subject.slice(0, 60)}" (${res.status}): ${detail.slice(0, 300)}`);
    throw new Error(`Resend rejected the email (${res.status}): ${detail.slice(0, 300)}`);
  }
  // The id can be looked up in the Resend dashboard (Emails) to see delivery status.
  const sent = (await res.json().catch(() => null)) as { id?: string } | null;
  console.info(`[email] sent "${message.subject.slice(0, 60)}" via Resend, id ${sent?.id ?? "?"}`);
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** The "reset your password" email (simple, works in every mail client, light and dark). */
export function resetPasswordEmail(opts: { name: string; link: string; minutes: number }): Pick<Email, "subject" | "html" | "text"> {
  const name = escapeHtml(opts.name || "there");
  const link = escapeHtml(opts.link);
  return {
    subject: "Reset your Totalio password",
    text: `Hi ${opts.name || "there"},

Someone (hopefully you) asked to reset the password for your Totalio account.
Open this link to choose a new password. It works once and expires in ${opts.minutes} minutes:

${opts.link}

If you didn't ask for this, you can ignore this email; your password won't change.

— Totalio`,
    html: `<!doctype html>
<html><body style="margin:0;padding:0;background:#f4f5fa;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#1f2433">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5fa;padding:32px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:16px;border:1px solid #e6e8f0">
<tr><td style="padding:32px 32px 8px" align="center">
<img src="${EMAIL_LOGO_URL}" width="48" height="48" alt="Totalio" style="display:block;margin:0 auto;width:48px;height:48px;border:0;border-radius:14px">
<h1 style="margin:20px 0 4px;font-size:20px;font-weight:700">Reset your password</h1>
</td></tr>
<tr><td style="padding:8px 32px 0;font-size:15px;line-height:1.6">
<p style="margin:0 0 12px">Hi ${name},</p>
<p style="margin:0 0 20px">Someone (hopefully you) asked to reset the password for your Totalio account. Tap the button to choose a new one.</p>
</td></tr>
<tr><td align="center" style="padding:4px 32px 24px">
<a href="${link}" style="display:inline-block;background:#5b4bf0;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 28px;border-radius:10px">Choose a new password</a>
</td></tr>
<tr><td style="padding:0 32px 28px;font-size:13px;line-height:1.6;color:#5d6478">
<p style="margin:0 0 10px">The link works once and expires in ${opts.minutes} minutes. If you didn't ask for this, ignore this email; your password won't change.</p>
<p style="margin:0;word-break:break-all">Button not working? Copy this link: <a href="${link}" style="color:#5b4bf0">${link}</a></p>
</td></tr>
</table>
<p style="margin:16px 0 0;font-size:12px;color:#8a90a2">Totalio</p>
</td></tr></table>
</body></html>`,
  };
}

/** The "confirm your email" code. */
export function verificationCodeEmail(opts: { name: string; code: string; minutes: number }): Pick<Email, "subject" | "html" | "text"> {
  const name = escapeHtml(opts.name.split(" ")[0] || "there");
  const code = escapeHtml(opts.code);
  return {
    subject: `${opts.code} is your Totalio verification code`,
    text: `Hi ${opts.name.split(" ")[0] || "there"},

Welcome to Totalio! Enter this code to confirm your email address:

${opts.code}

It expires in ${opts.minutes} minutes. If you didn't create a Totalio account, you can ignore this email.

— Totalio`,
    html: `<!doctype html>
<html><body style="margin:0;padding:0;background:#f4f5fa;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#1f2433">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5fa;padding:32px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:16px;border:1px solid #e6e8f0">
<tr><td style="padding:32px 32px 8px" align="center">
<img src="${EMAIL_LOGO_URL}" width="48" height="48" alt="Totalio" style="display:block;margin:0 auto;width:48px;height:48px;border:0;border-radius:14px">
<h1 style="margin:20px 0 4px;font-size:20px;font-weight:700">Confirm your email</h1>
</td></tr>
<tr><td style="padding:8px 32px 0;font-size:15px;line-height:1.6" align="center">
<p style="margin:0 0 16px">Hi ${name}, welcome to Totalio! Enter this code to confirm your email address:</p>
<div style="display:inline-block;font-size:32px;letter-spacing:10px;font-weight:700;padding:14px 22px;border-radius:12px;background:#f1efff;color:#3b2fc9;font-family:ui-monospace,Menlo,Consolas,monospace">${code}</div>
</td></tr>
<tr><td style="padding:20px 32px 28px;font-size:13px;line-height:1.6;color:#5d6478" align="center">
<p style="margin:0">The code expires in ${opts.minutes} minutes. If you didn't create a Totalio account, you can ignore this email.</p>
</td></tr>
</table>
<p style="margin:16px 0 0;font-size:12px;color:#8a90a2">Totalio</p>
</td></tr></table>
</body></html>`,
  };
}
