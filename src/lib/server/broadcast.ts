import "server-only";
import { z } from "zod";
import { badRequest } from "./http";
import { audit } from "./audit";
import { EMAIL_LOGO_URL, emailConfigured } from "./email";
import { filterUsers } from "./admin";
import { prisma } from "./db";
import { SITE } from "@/lib/site";
import { cleanAnnouncement, firstName } from "@/lib/announcement";

/*
 * Admin announcements ("A new update is coming, please back up your data").
 *
 * Sent through Resend (the same provider as password-reset emails), one
 * message per person so nobody sees anyone else's address. The sender is
 * BROADCAST_FROM (default "Totalio <support@totalio.in>") and replies go to
 * the support inbox (Zoho). The domain must be verified in Resend.
 *
 * Suspended accounts and unverified email addresses never receive announcements.
 */

export const AUDIENCES = ["active", "all", "subscribed", "limit", "expired", "free", "frequent", "sleeping", "dormant", "new"] as const;
export type Audience = (typeof AUDIENCES)[number];

const audienceSchema = z.enum(AUDIENCES).default("active");

export const broadcastSchema = z.object({
  audience: audienceSchema,
  subject: z.string().trim().min(3, "Write a subject").max(150, "Keep the subject under 150 characters"),
  message: z
    .string()
    .trim()
    .max(10_000, "The message is too long")
    .refine((m) => cleanAnnouncement(m).length >= 10, "Write the message (the greeting and sign-off are added for you)"),
  /** Addresses taken out of the chosen group by the admin */
  exclude: z.array(z.string().trim().toLowerCase().max(254)).max(5000).optional().default([]),
  /** Addresses the admin added by hand (users or not) */
  extra: z.array(z.string().trim().toLowerCase().email("One of the added addresses isn't a valid email")).max(500, "Add at most 500 addresses by hand").optional().default([]),
  /** Send only to the support inbox, to check how it looks */
  test: z.boolean().optional().default(false),
});

function env(name: string): string {
  const raw = (process.env[name] ?? "").trim();
  const m = /^(["'])([\s\S]*)\1$/.exec(raw);
  return m ? m[2] : raw;
}
const fromAddress = () => env("BROADCAST_FROM") || `${SITE.name} <${SITE.email}>`;

/** Recipients (name + email) for an audience. "active" = signed in or used the app in the last 30 days. */
export async function audienceRecipients(audience: unknown) {
  const a = audienceSchema.parse(audience);
  const { list } = await filterUsers({ filter: a === "active" ? "all" : a, pageSize: 100 });
  const since30 = Date.now() - 30 * 86_400_000;
  return list
    // Unconfirmed addresses may be fake; only email people who verified (or signed up before verification existed).
    .filter((u) => !u.suspended && !u.emailPending)
    .filter((u) => a !== "active" || (!!u.lastActiveAt && Date.parse(u.lastActiveAt) >= since30))
    .map((u) => ({ id: u.id, name: u.name, email: u.email }));
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Plain text written in the admin form → simple branded HTML (paragraphs, line breaks, links). */
export function announcementEmail(opts: { name: string; subject: string; message: string }) {
  const greeting = `Hi ${firstName(opts.name)},`;
  const message = cleanAnnouncement(opts.message);
  const signOff = `— The ${SITE.name} team`;
  const paragraphs = message
    .split(/\n{2,}/)
    .map((p) =>
      escapeHtml(p)
        .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#5b4bf0">$1</a>')
        .replace(/\n/g, "<br>"),
    )
    .map((p) => `<p style="margin:0 0 14px">${p}</p>`)
    .join("");
  const footer = `You're receiving this because you have a ${SITE.name} account. Questions? Just reply to this email.`;
  return {
    subject: opts.subject,
    text: `${greeting}\n\n${message}\n\n${signOff}\n${SITE.url}\n\n${footer}`,
    html: `<!doctype html>
<html><body style="margin:0;padding:0;background:#f4f5fa;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#1f2433">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5fa;padding:32px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;border:1px solid #e6e8f0">
<tr><td style="padding:28px 32px 8px">
<img src="${EMAIL_LOGO_URL}" width="44" height="44" alt="Totalio" style="display:block;width:44px;height:44px;border:0;border-radius:12px">
<h1 style="margin:18px 0 0;font-size:20px;font-weight:700">${escapeHtml(opts.subject)}</h1>
</td></tr>
<tr><td style="padding:16px 32px 8px;font-size:15px;line-height:1.65">
<p style="margin:0 0 14px">${escapeHtml(greeting)}</p>
${paragraphs}
<p style="margin:18px 0 0">${escapeHtml(signOff)}</p>
</td></tr>
<tr><td align="center" style="padding:16px 32px 28px">
<a href="${SITE.url}" style="display:inline-block;background:#5b4bf0;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:11px 24px;border-radius:10px">Open ${SITE.name}</a>
</td></tr>
</table>
<p style="margin:16px 0 0;font-size:12px;color:#8a90a2;max-width:560px">${escapeHtml(footer)}</p>
</td></tr></table>
</body></html>`,
  };
}

/** The group, minus the addresses the admin removed, plus the ones added by hand (matched to accounts where possible). */
async function finalRecipients(audience: Audience, exclude: string[], extra: string[]) {
  const removed = new Set(exclude);
  const list: { id: string | null; name: string; email: string }[] = (await audienceRecipients(audience))
    .filter((r) => !removed.has(r.email.toLowerCase()))
    .map((r) => ({ ...r, id: r.id as string | null }));
  const have = new Set(list.map((r) => r.email.toLowerCase()));
  const add = [...new Set(extra)].filter((e) => !have.has(e) && !removed.has(e));
  if (add.length) {
    const users = await prisma.user.findMany({ where: { email: { in: add }, isDemo: false }, select: { id: true, name: true, email: true } });
    const byEmail = new Map(users.map((u) => [u.email.toLowerCase(), u]));
    for (const e of add) {
      const u = byEmail.get(e);
      list.push(u ? { id: u.id, name: u.name ?? "", email: u.email } : { id: null, name: "", email: e });
    }
  }
  return list;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Sends the announcement. Returns how many were accepted by Resend and which failed. */
export async function sendBroadcast(input: unknown) {
  const v = broadcastSchema.parse(input);
  const dev = !emailConfigured();
  if (dev && process.env.NODE_ENV === "production") throw badRequest("Email isn't set up: add RESEND_API_KEY in the environment variables.");

  const recipients = v.test
    ? [{ id: null as string | null, name: "Totalio team", email: SITE.email }]
    : await finalRecipients(v.audience, v.exclude, v.extra);
  if (!recipients.length) throw badRequest("No users in this group.");
  if (recipients.length > 5000) throw badRequest("That's more than 5,000 people; send to a smaller group.");

  const from = fromAddress();
  let sent = 0;
  const failed: string[] = [];
  for (let i = 0; i < recipients.length; i += 100) {
    const chunk = recipients.slice(i, i + 100);
    const payload = chunk.map((r) => {
      const m = announcementEmail({ name: r.name, subject: v.subject, message: v.message });
      return { from, to: [r.email], reply_to: SITE.email, subject: m.subject, html: m.html, text: m.text };
    });
    if (dev) {
      console.log(`\n✉️  [dev broadcast] "${v.subject}" to ${chunk.length}: ${chunk.map((r) => r.email).join(", ")}\n`);
      sent += chunk.length;
      continue;
    }
    const res = await fetch("https://api.resend.com/emails/batch", {
      method: "POST",
      headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      cache: "no-store",
    });
    if (res.ok) sent += chunk.length;
    else {
      const detail = await res.text().catch(() => "");
      console.error(`[broadcast] Resend rejected a batch (${res.status}): ${detail.slice(0, 300)}`);
      failed.push(...chunk.map((r) => r.email));
      // The first batch failing usually means a setup problem (key, unverified domain): stop and say so.
      if (i === 0) throw badRequest(`Resend didn't accept the emails (${res.status}). ${detail.slice(0, 200)}`);
    }
    if (i + 100 < recipients.length) await sleep(700); // stay under Resend's rate limit
  }

  if (!v.test) {
    const ids = recipients.filter((r) => r.id && !failed.includes(r.email)).map((r) => r.id!);
    if (ids.length) {
      await audit(ids.map((userId) => ({ userId, actor: "admin" as const, action: "admin.email", summary: `Admin sent an announcement: "${v.subject.slice(0, 120)}"` })));
    }
  }
  return { sent, failed, test: v.test, dev };
}

/** For the "copy emails" helper: only what's needed. */
export async function audienceEmails(audience: unknown) {
  const list = await audienceRecipients(audience);
  return { count: list.length, recipients: list.map(({ name, email }) => ({ name, email })) };
}
