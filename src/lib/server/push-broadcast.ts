import "server-only";
import { z } from "zod";
import { prisma } from "./db";
import { badRequest } from "./http";
import { audit } from "./audit";
import { AUDIENCES, audienceRecipients } from "./broadcast";
import { announcementPush } from "./push-alerts";

/*
 * Admin announcements as phone notifications (iPhone and Android apps): the
 * same groups as the email announcements, but only people with the app and
 * announcements switched on are reached. Shown under "Announcements" in the
 * app's notification settings, which people can turn off.
 *
 * The admin can also schedule one for later (ScheduledPush). Due ones are sent by
 * runDuePushes(), which runs at most once a minute per server instance after any API
 * request (route() in http.ts), when the admin page lists them, from the daily cron, and
 * from GET /api/cron/push (point an outside every-5-minutes cron at it, with CRON_SECRET,
 * to send on time even when nobody is using Totalio).
 */

/** Screens a notification can open in the app. */
export const PUSH_LINKS = ["/dashboard", "/expenses?add=1", "/reports", "/budgets", "/cash", "/plans", "/settings"] as const;

const MAX_AHEAD_DAYS = 90;

export const pushBroadcastSchema = z.object({
  audience: z.enum(AUDIENCES).default("active"),
  title: z.string().trim().min(3, "Write a title").max(65, "Keep the title under 65 characters"),
  message: z.string().trim().min(5, "Write the message").max(240, "Keep the message under 240 characters"),
  url: z.enum(PUSH_LINKS).default("/dashboard"),
  /** ISO time to send it at; leave out to send now. */
  sendAt: z.coerce
    .date()
    .optional()
    .refine((d) => !d || d.getTime() > Date.now() + 60_000, "Pick a time at least a minute from now")
    .refine((d) => !d || d.getTime() < Date.now() + MAX_AHEAD_DAYS * 86_400_000, `Pick a time within ${MAX_AHEAD_DAYS} days`),
});

/** A send that started this long ago and never finished (the server stopped) is marked failed, never sent twice. */
const STUCK_MS = 10 * 60_000;

/** People of the group who have the app (a phone registered for notifications). */
async function reachable(audience: unknown) {
  const ids = (await audienceRecipients(audience)).map((r) => r.id);
  const withApp = new Set<string>();
  for (let i = 0; i < ids.length; i += 1000) {
    const rows = await prisma.pushDevice.findMany({ where: { userId: { in: ids.slice(i, i + 1000) } }, select: { userId: true }, distinct: ["userId"] });
    rows.forEach((r) => withApp.add(r.userId));
  }
  return [...withApp];
}

export async function pushAudienceCount(audience: unknown) {
  return { count: (await reachable(audience)).length };
}

type Announcement = { audience: string; title: string; message: string; url: string };

async function deliver(v: Announcement) {
  const ids = await reachable(v.audience);
  if (!ids.length) return { people: 0, sent: 0 };
  const sent = await announcementPush({ title: v.title, body: v.message, url: v.url }, ids);
  await audit(ids.map((userId) => ({ userId, actor: "admin" as const, action: "admin.push", summary: `Admin sent an app notification: "${v.title.slice(0, 120)}"` })));
  return { people: ids.length, sent };
}

/** Sends now, or with sendAt schedules it ({ scheduled }). */
export async function sendPushBroadcast(input: unknown) {
  const v = pushBroadcastSchema.parse(input);
  if (v.sendAt) {
    const row = await prisma.scheduledPush.create({ data: { audience: v.audience, title: v.title, message: v.message, url: v.url, sendAt: v.sendAt } });
    return { scheduled: toScheduled(row) };
  }
  const r = await deliver(v);
  if (!r.people) throw badRequest("Nobody in this group has the app with notifications on.");
  return r;
}

type Row = Awaited<ReturnType<typeof prisma.scheduledPush.findFirstOrThrow>>;
const toScheduled = (r: Row) => ({
  id: r.id,
  audience: r.audience,
  title: r.title,
  message: r.message,
  url: r.url,
  sendAt: r.sendAt.toISOString(),
  status: r.status as "pending" | "sending" | "sent" | "failed" | "cancelled",
  people: r.people,
  sent: r.sent,
  error: r.error,
  sentAt: r.sentAt?.toISOString() ?? null,
});
export type ScheduledPushView = ReturnType<typeof toScheduled>;

/** Waiting ones (soonest first), then the last 20 sent, failed or cancelled. */
export async function listScheduledPushes() {
  await runDuePushes();
  const [upcoming, past] = await Promise.all([
    prisma.scheduledPush.findMany({ where: { status: { in: ["pending", "sending"] } }, orderBy: { sendAt: "asc" } }),
    prisma.scheduledPush.findMany({ where: { status: { in: ["sent", "failed", "cancelled"] } }, orderBy: { sendAt: "desc" }, take: 20 }),
  ]);
  return { items: [...upcoming, ...past].map(toScheduled) };
}

export async function cancelScheduledPush(id: string) {
  const { count } = await prisma.scheduledPush.updateMany({ where: { id, status: "pending" }, data: { status: "cancelled" } });
  if (!count) throw badRequest("This notification is already being sent or was sent.");
  return { ok: true };
}

/** Sends every scheduled announcement that is due. Each is claimed first, so two servers never send one twice. Never throws. */
export async function runDuePushes() {
  try {
    const now = new Date();
    const stuckBefore = new Date(now.getTime() - STUCK_MS);
    // One query finds both what's due and what got stuck while sending; usually it finds nothing,
    // and that is all this costs (it runs after API requests, so it must stay cheap).
    const found = await prisma.scheduledPush.findMany({
      where: { OR: [{ status: "pending", sendAt: { lte: now } }, { status: "sending", updatedAt: { lt: stuckBefore } }] },
      orderBy: { sendAt: "asc" },
      take: 20,
    });
    const stuck = found.filter((r) => r.status === "sending").map((r) => r.id);
    if (stuck.length) {
      await prisma.scheduledPush.updateMany({
        where: { id: { in: stuck }, status: "sending", updatedAt: { lt: stuckBefore } },
        data: { status: "failed", error: "Sending stopped part way. Some people may have got it." },
      });
    }
    const due = found.filter((r) => r.status === "pending").slice(0, 5);
    let done = 0;
    for (const row of due) {
      const { count } = await prisma.scheduledPush.updateMany({ where: { id: row.id, status: "pending" }, data: { status: "sending" } });
      if (!count) continue;
      try {
        const r = await deliver(row);
        await prisma.scheduledPush.update({
          where: { id: row.id },
          data: { status: "sent", people: r.people, sent: r.sent, sentAt: new Date(), error: r.people ? null : "Nobody in this group had the app with notifications on." },
        });
        done++;
      } catch (e) {
        await prisma.scheduledPush.update({ where: { id: row.id }, data: { status: "failed", error: (e as Error).message.slice(0, 300) } });
      }
    }
    return { sent: done };
  } catch (e) {
    console.error("[push] scheduled sending failed:", (e as Error).message);
    return { sent: 0 };
  }
}
