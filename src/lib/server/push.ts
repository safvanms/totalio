import "server-only";
import { z } from "zod";
import { prisma } from "./db";
import { HttpError } from "./http";
import type { SessionUser } from "./auth";

/*
 * Push notifications for the mobile app, sent through the Expo push service
 * (which delivers to APNs on iOS and FCM on Android). The app registers its
 * Expo push token after sign-in (POST /api/devices) and removes it on sign-out.
 *
 * Sending never blocks or fails a request: callers schedule it with next/server's
 * after(), and errors are only logged. Tokens the service reports as gone
 * (app uninstalled, notifications revoked) are deleted.
 *
 * Optional: EXPO_ACCESS_TOKEN (Expo dashboard → Access tokens) when "Enhanced
 * push security" is turned on for the project.
 */

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
const TOKEN_RE = /^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{10,200}\]$/;
const MAX_DEVICES_PER_USER = 10;
/**
 * Every Totalio notification plays the app's own tone (mobile/assets/sounds, bundled by app.config.ts).
 * iOS takes the file name per message. Android takes the sound from the channel, and a channel's sound
 * can't change once made, so newer apps make "<kind>-tone" channels and say so when they register.
 * Older builds only have "<kind>", and a push to a channel the phone doesn't have is dropped.
 */
const TONE = "daily_reminder.wav";

/**
 * Kinds of notification; each can be switched off per device in the app's settings
 * (and each is its own Android channel). Devices registered before a kind existed get it (on by default).
 *  budget  · a budget passed its alert level or its limit
 *  plan    · payment received, plan ending soon
 *  account · important account changes
 *  summary · the weekly (Sunday evening) and monthly (1st) spending summaries
 *  savings · Savings milestones (25 / 50 / 75 % and goal reached)
 *  news    · announcements from the Totalio team (admin), "we're back" after maintenance
 */
export const PUSH_KINDS = ["budget", "plan", "account", "summary", "savings", "news"] as const;
export type PushKind = (typeof PUSH_KINDS)[number];
export type PushPrefs = Record<PushKind, boolean>;
const DEFAULT_PREFS: PushPrefs = { budget: true, plan: true, account: true, summary: true, savings: true, news: true };

export interface PushMessage {
  title: string;
  body: string;
  /** Opened in the app when the notification is tapped, e.g. { url: "/budgets" } */
  data?: Record<string, string>;
  kind: PushKind;
}

const prefsSchema = z.object({ budget: z.boolean(), plan: z.boolean(), account: z.boolean(), summary: z.boolean(), savings: z.boolean(), news: z.boolean() }).partial();
const registerSchema = z.object({
  token: z.string().regex(TOKEN_RE, "Invalid push token"),
  platform: z.enum(["ios", "android"]),
  appVersion: z.string().max(40).optional(),
  prefs: prefsSchema.optional(),
  /** The app has made the "<kind>-tone" Android channels (see TONE above). */
  tone: z.boolean().optional(),
});

const readPrefs = (raw: string): PushPrefs => {
  try {
    return { ...DEFAULT_PREFS, ...prefsSchema.parse(JSON.parse(raw)) };
  } catch {
    return DEFAULT_PREFS;
  }
};

/** Registers (or moves to this user) the device's push token. */
export async function registerDevice(user: SessionUser, input: unknown) {
  if (user.viaAdmin) throw new HttpError(409, "Push notifications are only for the account owner's own devices.");
  const d = registerSchema.parse(input);
  const existing = await prisma.pushDevice.findUnique({ where: { token: d.token } });
  const prefs = JSON.stringify({ ...(existing ? readPrefs(existing.prefs) : DEFAULT_PREFS), ...d.prefs });
  const row = await prisma.pushDevice.upsert({
    where: { token: d.token },
    // A phone that signs into another account stops getting the previous account's notifications.
    update: { userId: user.id, platform: d.platform, appVersion: d.appVersion ?? null, prefs, tone: d.tone ?? false, lastSeenAt: new Date() },
    create: { userId: user.id, token: d.token, platform: d.platform, appVersion: d.appVersion ?? null, prefs, tone: d.tone ?? false },
  });
  // Keep the newest few devices per person.
  const old = await prisma.pushDevice.findMany({ where: { userId: user.id }, orderBy: { lastSeenAt: "desc" }, skip: MAX_DEVICES_PER_USER, select: { id: true } });
  if (old.length) await prisma.pushDevice.deleteMany({ where: { id: { in: old.map((o) => o.id) } } });
  return { id: row.id, prefs: readPrefs(row.prefs) };
}

/** Removes a device's token (sign-out, or notifications turned off in the app). */
export async function unregisterDevice(user: SessionUser, input: unknown) {
  const { token } = z.object({ token: z.string().max(260) }).parse(input);
  await prisma.pushDevice.deleteMany({ where: { token, userId: user.id } });
  return { ok: true };
}

/** The push token of the phone that made this request (the app sends it), so a notification about what it just did can skip it. */
export const requestPushToken = (req: Request) => {
  const t = req.headers.get("x-push-token")?.trim() ?? "";
  return TOKEN_RE.test(t) ? t : undefined;
};

/** Sends to every device of these people that wants this kind of notification (but `except`, a device's token). Never throws. */
export async function sendPush(userIds: string | string[], msg: PushMessage, opts: { except?: string } = {}): Promise<number> {
  const ids = Array.isArray(userIds) ? userIds : [userIds];
  return sendPushMany(ids.map((userId) => ({ userId, msg })), opts);
}

/**
 * Sends a different message to each person (summaries, announcements), 100 per
 * request to the Expo push service. Only devices that want the message's kind get it. Never throws.
 */
export async function sendPushMany(items: { userId: string; msg: PushMessage }[], opts: { except?: string } = {}): Promise<number> {
  try {
    if (!items.length) return 0;
    const byUser = new Map<string, PushMessage[]>();
    for (const it of items) byUser.set(it.userId, [...(byUser.get(it.userId) ?? []), it.msg]);
    const rows: { token: string; userId: string; prefs: string; tone: boolean }[] = [];
    const ids = [...byUser.keys()];
    for (let i = 0; i < ids.length; i += 1000) {
      rows.push(...(await prisma.pushDevice.findMany({ where: { userId: { in: ids.slice(i, i + 1000) } }, select: { token: true, userId: true, prefs: true, tone: true } })));
    }
    const out: { token: string; tone: boolean; msg: PushMessage }[] = [];
    for (const d of rows) {
      if (d.token === opts.except) continue;
      const prefs = readPrefs(d.prefs);
      for (const msg of byUser.get(d.userId) ?? []) if (prefs[msg.kind]) out.push({ token: d.token, tone: d.tone, msg });
    }
    if (!out.length) return 0;
    const headers: Record<string, string> = { "Content-Type": "application/json", Accept: "application/json" };
    const access = process.env.EXPO_ACCESS_TOKEN?.trim();
    if (access) headers.Authorization = `Bearer ${access}`;
    let sent = 0;
    for (let i = 0; i < out.length; i += 100) {
      const batch = out.slice(i, i + 100);
      const res = await fetch(EXPO_PUSH_URL, {
        method: "POST",
        headers,
        body: JSON.stringify(
          batch.map(({ token, tone, msg }) => ({
            to: token,
            title: msg.title,
            body: msg.body,
            data: { ...msg.data, kind: msg.kind },
            sound: TONE, // iOS
            channelId: tone ? `${msg.kind}-tone` : msg.kind, // Android notification channel (made by the app)
            priority: "high",
          })),
        ),
        cache: "no-store",
      });
      const json = (await res.json().catch(() => null)) as { data?: { status: string; details?: { error?: string } }[] } | null;
      if (!res.ok || !json?.data) {
        console.error("[push] Expo push service refused the batch:", res.status);
        continue;
      }
      const gone: string[] = [];
      json.data.forEach((t, k) => {
        if (t.status === "ok") sent++;
        else if (t.details?.error === "DeviceNotRegistered") gone.push(batch[k].token);
      });
      if (gone.length) await prisma.pushDevice.deleteMany({ where: { token: { in: gone } } });
    }
    return sent;
  } catch (e) {
    console.error("[push] sending failed:", (e as Error).message);
    return 0;
  }
}
