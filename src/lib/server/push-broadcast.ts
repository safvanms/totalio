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
 */

/** Screens a notification can open in the app. */
export const PUSH_LINKS = ["/dashboard", "/expenses?add=1", "/reports", "/budgets", "/cash", "/plans", "/settings"] as const;

export const pushBroadcastSchema = z.object({
  audience: z.enum(AUDIENCES).default("active"),
  title: z.string().trim().min(3, "Write a title").max(65, "Keep the title under 65 characters"),
  message: z.string().trim().min(5, "Write the message").max(240, "Keep the message under 240 characters"),
  url: z.enum(PUSH_LINKS).default("/dashboard"),
});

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

export async function sendPushBroadcast(input: unknown) {
  const v = pushBroadcastSchema.parse(input);
  const ids = await reachable(v.audience);
  if (!ids.length) throw badRequest("Nobody in this group has the app with notifications on.");
  const sent = await announcementPush({ title: v.title, body: v.message, url: v.url }, ids);
  await audit(ids.map((userId) => ({ userId, actor: "admin" as const, action: "admin.push", summary: `Admin sent an app notification: "${v.title.slice(0, 120)}"` })));
  return { people: ids.length, sent };
}
