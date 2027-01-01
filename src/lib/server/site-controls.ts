import "server-only";
import { after } from "next/server";
import { prisma } from "./db";
import { HttpError, badRequest, notFound } from "./http";
import {
  DEFAULT_EMERGENCY_MESSAGE,
  DEFAULT_EMERGENCY_TITLE,
  DEFAULT_PAUSE_MESSAGE,
  EMERGENCY_STATUS,
  emergencySchema,
  LOGO_MAX_BYTES,
  LOGO_TYPES,
  festivalLogoSchema,
  noticeSchema,
  signInPauseSchema,
  type AdminNotice,
  type Emergency,
  type FestivalLogoInfo,
  type NoticeAudience,
  type NoticeTone,
  type PublicNotice,
  type SignInPause,
} from "@/lib/notices";

/*
 * Site-wide controls from /admin/site and /admin/messages:
 *  - pausing new sign-ins (people already signed in carry on),
 *  - messages shown as a banner to signed-in people, or to everyone,
 *  - a festival logo that replaces the Totalio logo while it's set,
 *  - emergency mode: one message in place of every page and a closed API.
 * None of this touches anyone's entries.
 */

/* ------------------------------------------------------------------ */
/* Sign-ins                                                             */
/* ------------------------------------------------------------------ */

const SIGNINS = "signins";

export async function getSignInPause(): Promise<SignInPause> {
  const row = await prisma.siteSetting.findUnique({ where: { key: SIGNINS } }).catch(() => null);
  if (!row) return { paused: false, message: DEFAULT_PAUSE_MESSAGE, since: null };
  try {
    const v = JSON.parse(row.value) as Partial<SignInPause>;
    return { paused: !!v.paused, message: v.message?.trim() || DEFAULT_PAUSE_MESSAGE, since: v.since ?? null };
  } catch {
    return { paused: false, message: DEFAULT_PAUSE_MESSAGE, since: null };
  }
}

export async function setSignInPause(input: unknown): Promise<SignInPause> {
  const { paused, message } = signInPauseSchema.parse(input);
  const before = await getSignInPause();
  const value: SignInPause = {
    paused,
    message: message?.trim() || DEFAULT_PAUSE_MESSAGE,
    // Keep the original start time when only the message changes.
    since: paused ? (before.paused && before.since ? before.since : new Date().toISOString()) : null,
  };
  await prisma.siteSetting.upsert({ where: { key: SIGNINS }, create: { key: SIGNINS, value: JSON.stringify(value) }, update: { value: JSON.stringify(value) } });
  console.info(`[admin] sign-ins ${paused ? "paused" : "opened again"}`);
  return value;
}

/** Throws 503 with the admin's message while sign-ins are paused. */
export async function assertSignInsOpen() {
  const p = await getSignInPause();
  if (p.paused) throw new HttpError(503, p.message, { paused: true });
}

/** Ends every session of every account (the admin's own sign-in is separate and stays). */
export async function signEveryoneOut(): Promise<number> {
  const { count } = await prisma.session.deleteMany({});
  (await import("./auth")).forgetSessionLookups();
  console.info(`[admin] signed everyone out (${count} sessions)`);
  return count;
}

export async function signedInNow(): Promise<{ sessions: number; people: number }> {
  const rows = await prisma.session.findMany({
    where: { expiresAt: { gt: new Date() }, viaAdmin: false, user: { isDemo: false } },
    select: { userId: true },
  });
  return { sessions: rows.length, people: new Set(rows.map((r) => r.userId)).size };
}

/* ------------------------------------------------------------------ */
/* Emergency mode                                                       */
/* ------------------------------------------------------------------ */

const EMERGENCY = "emergency";
const OFF: Emergency = { on: false, title: DEFAULT_EMERGENCY_TITLE, message: DEFAULT_EMERGENCY_MESSAGE, since: null };

async function readEmergency(): Promise<Emergency> {
  const row = await prisma.siteSetting.findUnique({ where: { key: EMERGENCY } });
  if (!row) return OFF;
  try {
    const v = JSON.parse(row.value) as Partial<Emergency>;
    return { on: !!v.on, title: v.title?.trim() || DEFAULT_EMERGENCY_TITLE, message: v.message?.trim() || DEFAULT_EMERGENCY_MESSAGE, since: v.since ?? null };
  } catch {
    return OFF;
  }
}

// Every API request asks, so each server keeps the answer for a few seconds.
let cached: { at: number; value: Emergency } | null = null;
const CACHE_MS = 5_000;

/** Emergency mode, read at most every 5 s per server (`maxAgeMs` allows an older answer, for the pages' regular checks). */
export async function getEmergency(maxAgeMs = CACHE_MS): Promise<Emergency> {
  if (cached && Date.now() - cached.at < maxAgeMs) return cached.value;
  // If the database can't be read, keep the last answer (or off), never block the site by mistake.
  const value = await readEmergency().catch(() => cached?.value ?? OFF);
  cached = { at: Date.now(), value };
  return value;
}

export async function setEmergency(input: unknown): Promise<Emergency> {
  const { on, title, message, notify } = emergencySchema.parse(input);
  const before = await readEmergency().catch(() => OFF);
  const value: Emergency = {
    on,
    title: title?.trim() || DEFAULT_EMERGENCY_TITLE,
    message: message?.trim() || DEFAULT_EMERGENCY_MESSAGE,
    since: on ? (before.on && before.since ? before.since : new Date().toISOString()) : null,
  };
  await prisma.siteSetting.upsert({ where: { key: EMERGENCY }, create: { key: EMERGENCY, value: JSON.stringify(value) }, update: { value: JSON.stringify(value) } });
  cached = { at: Date.now(), value };
  console.info(`[admin] emergency mode ${on ? "on" : "off"}`);
  // A phone notification to everyone with the app, when the admin asked for it and the mode really changed.
  if (notify && before.on !== on) {
    const msg = on
      ? { title: value.title, body: value.message.length > 200 ? `${value.message.slice(0, 197)}…` : value.message }
      : { title: "Totalio is back", body: "Thanks for waiting. Everything is working again." };
    after(() => import("./push-alerts").then((m) => m.announcementPush(msg)).catch((e) => console.error("[push] emergency notice failed:", e)));
  }
  return value;
}

/** API paths that keep working in emergency mode: the admin area, and what the screens need to show the message. */
const OPEN_DURING_EMERGENCY = ["/api/admin/", "/api/emergency", "/api/mobile/config", "/api/brand/"];

/** Throws (status 423) while emergency mode is on, for every API path but the few above. */
export async function assertNoEmergency(req: Request) {
  const path = new URL(req.url).pathname;
  if (OPEN_DURING_EMERGENCY.some((p) => path.startsWith(p))) return;
  const e = await getEmergency();
  if (e.on) throw new HttpError(EMERGENCY_STATUS, e.message, { emergency: { on: true, title: e.title, message: e.message } });
}

/* ------------------------------------------------------------------ */
/* Messages                                                             */
/* ------------------------------------------------------------------ */

type NoticeRow = Awaited<ReturnType<typeof prisma.notice.findFirstOrThrow>>;

const toPublic = (n: NoticeRow): PublicNotice => ({
  id: n.id,
  title: n.title,
  message: n.message,
  tone: n.tone as NoticeTone,
  color: n.color,
  version: `${n.id}:${n.updatedAt.getTime()}`,
});

function toAdmin(n: NoticeRow, now = Date.now()): AdminNotice {
  return {
    ...toPublic(n),
    audience: n.audience as NoticeAudience,
    startsAt: n.startsAt.toISOString(),
    endsAt: n.endsAt.toISOString(),
    createdAt: n.createdAt.toISOString(),
    status: n.startsAt.getTime() > now ? "scheduled" : n.endsAt.getTime() <= now ? "ended" : "live",
  };
}

/*
 * Every page load shows the live messages, and they are the same for everyone: the ones not ended
 * yet (scheduled ones included) are read at most every 30 s per server and filtered by the clock on
 * each use, so a message still starts and ends on time. Adding, editing, ending or deleting one
 * clears this at once; other servers see the change within 30 s. A failed read isn't kept.
 */
const NOTICES_MS = 30_000;
let noticeCache: { at: number; rows: NoticeRow[] } | null = null;
let noticeRead: Promise<NoticeRow[]> | null = null;
const forgetNotices = () => {
  noticeCache = null;
  noticeRead = null;
};

async function upcomingNotices(): Promise<NoticeRow[]> {
  if (noticeCache && Date.now() - noticeCache.at < NOTICES_MS) return noticeCache.rows;
  const read = (noticeRead ??= prisma.notice
    .findMany({ where: { endsAt: { gt: new Date() } }, orderBy: { startsAt: "desc" }, take: 50 })
    .then((rows) => {
      if (noticeRead === read) noticeCache = { at: Date.now(), rows };
      return rows;
    })
    .finally(() => {
      if (noticeRead === read) noticeRead = null;
    }));
  return read;
}

/** Messages showing right now. Visitors who aren't signed in only get the "everyone" ones. */
export async function liveNotices(signedIn: boolean): Promise<PublicNotice[]> {
  const rows = await upcomingNotices().catch(() => []);
  const now = Date.now();
  return rows
    .filter((r) => r.startsAt.getTime() <= now && r.endsAt.getTime() > now && (signedIn || r.audience === "everyone"))
    .slice(0, 3)
    .map(toPublic);
}

export async function listNotices(): Promise<AdminNotice[]> {
  const rows = await prisma.notice.findMany({ orderBy: [{ endsAt: "desc" }], take: 100 });
  const now = Date.now();
  const order = { live: 0, scheduled: 1, ended: 2 } as const;
  return rows.map((r) => toAdmin(r, now)).sort((a, b) => order[a.status] - order[b.status]);
}

export async function createNotice(input: unknown): Promise<AdminNotice> {
  const v = noticeSchema.parse(input);
  const row = await prisma.notice.create({ data: { ...v, title: v.title || null } });
  forgetNotices();
  return toAdmin(row);
}

export async function updateNotice(id: string, input: unknown): Promise<AdminNotice> {
  if (!(await prisma.notice.findUnique({ where: { id }, select: { id: true } }))) throw notFound("Message");
  const v = noticeSchema.parse(input);
  const row = await prisma.notice.update({ where: { id }, data: { ...v, title: v.title || null } });
  forgetNotices();
  return toAdmin(row);
}

/** Ends a message now (kept in the list as ended). */
export async function endNotice(id: string): Promise<AdminNotice> {
  const n = await prisma.notice.findUnique({ where: { id } });
  if (!n) throw notFound("Message");
  const now = new Date();
  const row = await prisma.notice.update({ where: { id }, data: { endsAt: now, ...(n.startsAt > now ? { startsAt: now } : {}) } });
  forgetNotices();
  return toAdmin(row);
}

export async function deleteNotice(id: string) {
  await prisma.notice.delete({ where: { id } });
  forgetNotices();
}

/* ------------------------------------------------------------------ */
/* Festival logo                                                        */
/* ------------------------------------------------------------------ */

const LOGO_ID = "current";

const isLive = (r: { startsAt: Date | null; endsAt: Date | null }, now = Date.now()) =>
  (!r.startsAt || r.startsAt.getTime() <= now) && (!r.endsAt || r.endsAt.getTime() > now);

/** The festival logo to show right now, or null for the usual Totalio logo. */
export async function liveFestivalLogo(): Promise<{ data: Buffer; mime: string; updatedAt: Date } | null> {
  const row = await prisma.festivalLogo.findUnique({ where: { id: LOGO_ID } }).catch(() => null);
  if (!row || !isLive(row)) return null;
  return { data: Buffer.from(row.data), mime: row.mime, updatedAt: row.updatedAt };
}

/**
 * Which logo is showing, as a short tag that changes whenever it does: the
 * festival logo's save time while one is live, otherwise "default". The app
 * puts it in the logo URL, so its image cache picks up a new logo at once.
 */
export async function logoVersion(): Promise<string> {
  const row = await prisma.festivalLogo
    .findUnique({ where: { id: LOGO_ID }, select: { startsAt: true, endsAt: true, updatedAt: true } })
    .catch(() => null);
  return row && isLive(row) ? String(row.updatedAt.getTime()) : "default";
}

/** The uploaded image whatever its dates (for the admin preview). */
export async function festivalLogoImage(): Promise<{ data: Buffer; mime: string } | null> {
  const row = await prisma.festivalLogo.findUnique({ where: { id: LOGO_ID }, select: { data: true, mime: true } });
  return row ? { data: Buffer.from(row.data), mime: row.mime } : null;
}

export async function festivalLogoInfo(): Promise<FestivalLogoInfo | null> {
  const row = await prisma.festivalLogo.findUnique({
    where: { id: LOGO_ID },
    select: { name: true, startsAt: true, endsAt: true, updatedAt: true },
  });
  if (!row) return null;
  return {
    name: row.name,
    startsAt: row.startsAt?.toISOString() ?? null,
    endsAt: row.endsAt?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
    live: isLive(row),
    previewUrl: `/api/admin/festival-logo/image?v=${row.updatedAt.getTime()}`,
  };
}

/** Checks the file really is the image type it claims (by its first bytes). */
function sniff(buf: Buffer): (typeof LOGO_TYPES)[number] | null {
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length > 12 && buf.subarray(0, 4).toString("latin1") === "RIFF" && buf.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}

export async function saveFestivalLogo(input: unknown): Promise<FestivalLogoInfo> {
  const v = festivalLogoSchema.parse(input);
  const dates = { name: v.name || null, startsAt: v.startsAt ?? null, endsAt: v.endsAt ?? null };
  if (dates.endsAt && dates.endsAt.getTime() <= Date.now()) throw badRequest("The end date is already in the past.");
  if (!v.image) {
    const existing = await prisma.festivalLogo.findUnique({ where: { id: LOGO_ID }, select: { id: true } });
    if (!existing) throw badRequest("Choose an image for the festival logo.");
    await prisma.festivalLogo.update({ where: { id: LOGO_ID }, data: dates });
  } else {
    const m = /^data:([\w/+.-]+);base64,([A-Za-z0-9+/=]+)$/.exec(v.image);
    if (!m) throw badRequest("Couldn't read that image. Try a PNG, WebP or JPEG file.");
    const data = Buffer.from(m[2], "base64");
    if (data.length > LOGO_MAX_BYTES) throw badRequest("The image is too large. Use one under 600 KB.");
    const mime = sniff(data);
    if (!mime) throw badRequest("Only PNG, WebP and JPEG images can be used.");
    await prisma.festivalLogo.upsert({ where: { id: LOGO_ID }, create: { id: LOGO_ID, data, mime, ...dates }, update: { data, mime, ...dates } });
  }
  console.info("[admin] festival logo saved");
  return (await festivalLogoInfo())!;
}

export async function removeFestivalLogo() {
  await prisma.festivalLogo.deleteMany({ where: { id: LOGO_ID } });
  console.info("[admin] festival logo removed");
}
