import { prisma } from "@/lib/server/db";
import { HttpError } from "@/lib/server/http";
import { BUSINESS_PLAN_ID } from "@/lib/plans";
import { parseClient, type ClientApp, type DeviceKind } from "@/lib/client-device";

/*
 * Admin → Insights: how Totalio is used, from metadata only: sign-ups, sign-ins,
 * the type and time of each logged action, devices, plans and payments.
 * Nothing here reads what people entered (names, amounts, notes), so encrypted
 * Business data stays out of reach, as everywhere in /admin.
 *
 * Days and hours are counted in India time (IST, UTC+5:30).
 */

const IST_MS = 330 * 60_000;
const DAY_MS = 86_400_000;
/** Activity rows read at most (keeps the page fast on very large ranges) */
const MAX_ROWS = 250_000;

export const INSIGHT_RANGES = [1, 7, 30, 90, 180, 365] as const;
/** Longest custom range, in days (activity history is kept for 13 months). */
export const MAX_CUSTOM_DAYS = 400;
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
export type InsightRange = (typeof INSIGHT_RANGES)[number];

export type { DeviceKind, ClientApp };

/** One device someone used: the Totalio app (Android / iOS) or the website in a browser. */
export interface DeviceUse {
  /** "Totalio iOS app 1.0.4 · iOS 18.1", "Chrome on Windows (website)" (the newest seen) */
  label: string;
  /** "iOS app", "Chrome on Windows" */
  short: string;
  client: ClientApp;
  kind: DeviceKind;
  /** Sign-ins from it in this range */
  signIns: number;
  /** Latest sign-in or action from it (ISO) */
  lastAt: string;
  /** Where its latest sign-in came from, when known */
  place: { country: string | null; region: string | null; city: string | null } | null;
}

/** People and sign-ins at one place (city level); lat/lon from the IP lookup, null for older rows. */
export interface PlaceStat {
  country: string | null;
  region: string | null;
  city: string | null;
  lat: number | null;
  lon: number | null;
  people: number;
  signIns: number;
}

export interface InsightUser {
  id: string;
  name: string;
  email: string;
  actions: number;
  logins: number;
  activeDays: number;
  devices: number;
  /** Every device in this range, most recently used first */
  deviceList: DeviceUse[];
  /** Sessions still signed in right now (not expired, not an admin "open account"). */
  liveSessions: number;
  lastSeen: string | null;
}

export interface Insights {
  days: number;
  from: string;
  to: string;
  /** True when the range had more activity rows than were read */
  sampled: boolean;
  kpis: {
    totalUsers: number;
    newUsers: number;
    activeUsers: number;
    activeToday: number;
    logins: number;
    failedLogins: number;
    actions: number;
    multiDeviceUsers: number;
    paidUsers: number;
    revenue: number;
  };
  /** One row per day: yyyy-mm-dd */
  daily: { date: string; signups: number; logins: number; failed: number; activeUsers: number; actions: number }[];
  /** Actions per day split by area (top areas + "other") */
  areas: string[];
  dailyAreas: Record<string, number | string>[];
  areaTotals: { area: string; count: number }[];
  /** [weekday 0=Mon..6][hour 0..23] action counts */
  heatmap: number[][];
  devices: { kind: DeviceKind; users: number }[];
  /** Website (browsers) only; the apps are in `clients` */
  browsers: { name: string; users: number }[];
  /** People by where they used Totalio: website, Android app, iOS app */
  clients: { client: ClientApp; users: number }[];
  /** Sign-ins in this range, by place (people = different people who signed in there) */
  signInPlaces: PlaceStat[];
  /** Every account by the place of its latest sign-in (all time, not the range) */
  peoplePlaces: PlaceStat[];
  /** Sign-ins and people with no known place (older sign-ins, local testing) */
  placesUnknown: { people: number; signIns: number };
  systems: { name: string; users: number }[];
  methods: { method: string; count: number }[];
  /** Users by how many different devices they signed in from */
  deviceCounts: { devices: string; users: number }[];
  plans: { plan: string; users: number }[];
  revenueByMonth: { month: string; amount: number; payments: number }[];
  topActive: InsightUser[];
  topLogins: InsightUser[];
  multiDevice: InsightUser[];
}

const dayKey = (d: Date) => new Date(d.getTime() + IST_MS).toISOString().slice(0, 10);

const AREA_LABELS: Record<string, string> = {
  expense: "Expenses",
  cash: "Money in",
  category: "Categories",
  settings: "Settings",
  data: "Import & export",
  auth: "Sign-in",
  account: "Account",
  vault: "Encryption",
  billing: "Plan",
  loan: "Borrow & lend",
  budget: "Budgets",
};
const areaLabel = (a: string) => AREA_LABELS[a] ?? a.charAt(0).toUpperCase() + a.slice(1);

type Place = { country: string | null; region: string | null; city: string | null; lat?: number | null; lon?: number | null };

/** Groups rows by city (country | region | city) with people, sign-ins and the average map position. */
function byPlace(rows: { userId: string; place: Place; signIn: boolean }[]): { list: PlaceStat[]; unknown: { people: number; signIns: number } } {
  const groups = new Map<string, { p: Place; users: Set<string>; signIns: number; lat: number; lon: number; n: number }>();
  const unknownUsers = new Set<string>();
  let unknownSignIns = 0;
  for (const r of rows) {
    if (!r.place.country) {
      unknownUsers.add(r.userId);
      if (r.signIn) unknownSignIns++;
      continue;
    }
    const key = [r.place.country, r.place.region ?? "", r.place.city ?? ""].join("|");
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { p: r.place, users: new Set(), signIns: 0, lat: 0, lon: 0, n: 0 }));
    g.users.add(r.userId);
    if (r.signIn) g.signIns++;
    if (r.place.lat != null && r.place.lon != null) {
      g.lat += r.place.lat;
      g.lon += r.place.lon;
      g.n++;
    }
  }
  const list = [...groups.values()]
    .map((g) => ({
      country: g.p.country,
      region: g.p.region,
      city: g.p.city,
      lat: g.n ? Math.round((g.lat / g.n) * 1000) / 1000 : null,
      lon: g.n ? Math.round((g.lon / g.n) * 1000) / 1000 : null,
      people: g.users.size,
      signIns: g.signIns,
    }))
    .sort((x, y) => y.people - x.people || y.signIns - x.signIns)
    .slice(0, 400);
  return { list, unknown: { people: unknownUsers.size, signIns: unknownSignIns } };
}

function topN<T>(map: Map<string, T>, n: number, by: (v: T) => number) {
  return [...map.entries()].sort((a, b) => by(b[1]) - by(a[1])).slice(0, n);
}

/**
 * The range: the last `days` days (today included, 1 = today only), or a custom
 * from–to pair of India-time dates ("yyyy-MM-dd"), both ends included.
 */
export function insightRange(range: { days?: number; from?: string | null; to?: string | null }) {
  const now = new Date();
  const todayIst = dayKey(now);
  const todayMs = Date.parse(`${todayIst}T00:00:00.000Z`);
  let fromMs: number;
  let toMs: number;
  const custom = range.from && range.to && DATE_KEY.test(range.from) && DATE_KEY.test(range.to);
  if (custom) {
    fromMs = Date.parse(`${range.from}T00:00:00.000Z`);
    toMs = Math.min(Date.parse(`${range.to}T00:00:00.000Z`), todayMs);
    if (Number.isNaN(fromMs) || Number.isNaN(toMs)) throw new HttpError(400, "Pick a valid date range.");
    if (fromMs > toMs) [fromMs, toMs] = [toMs, fromMs];
    fromMs = Math.max(fromMs, toMs - (MAX_CUSTOM_DAYS - 1) * DAY_MS);
  } else {
    const days = (INSIGHT_RANGES as readonly number[]).includes(range.days ?? 0) ? range.days! : 30;
    toMs = todayMs;
    fromMs = todayMs - (days - 1) * DAY_MS;
  }
  // IST midnight at the start of the first day, and at the end of the last day.
  return { fromMs, toMs, since: new Date(fromMs - IST_MS), until: new Date(toMs + DAY_MS - IST_MS) };
}

/** Only the two user counts on the Insights page (for its refresh button): 2 queries, nothing else. */
export async function countInsightUsers(range: { days?: number; from?: string | null; to?: string | null }) {
  const { since, until } = insightRange(range);
  const [totalUsers, newUsers] = await Promise.all([
    prisma.user.count({ where: { isDemo: false } }),
    prisma.user.count({ where: { isDemo: false, createdAt: { gte: since, lt: until } } }),
  ]);
  return { totalUsers, newUsers };
}

export async function getInsights(range: { days?: number; from?: string | null; to?: string | null }): Promise<Insights> {
  const now = new Date();
  const { fromMs, toMs, since, until } = insightRange(range);
  const days = Math.round((toMs - fromMs) / DAY_MS) + 1;
  const fromIst = new Date(fromMs);

  const realUser = { isDemo: false };
  const [users, logs, sessions, payments] = await Promise.all([
    prisma.user.findMany({
      where: realUser,
      select: {
        id: true, name: true, email: true, createdAt: true, lastLoginAt: true, paidUntil: true, trialEndedAt: true,
        lastLoginCountry: true, lastLoginRegion: true, lastLoginCity: true, lastLoginLat: true, lastLoginLon: true,
      },
    }),
    prisma.auditLog.findMany({
      where: { createdAt: { gte: since, lt: until }, user: realUser },
      select: { userId: true, actor: true, action: true, area: true, userAgent: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: MAX_ROWS,
    }),
    prisma.session.findMany({
      where: { createdAt: { gte: since, lt: until }, viaAdmin: false, user: realUser },
      select: { userId: true, userAgent: true, method: true, createdAt: true, country: true, region: true, city: true, lat: true, lon: true },
    }),
    prisma.payment.findMany({
      where: { status: "paid" },
      select: { userId: true, amount: true, plan: true, paidAt: true, createdAt: true, provider: true },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  // ---- days
  const dayList: string[] = [];
  for (let i = 0; i < days; i++) dayList.push(new Date(fromIst.getTime() + i * DAY_MS).toISOString().slice(0, 10));
  const daily = new Map(dayList.map((d) => [d, { date: d, signups: 0, logins: 0, failed: 0, activeUsers: 0, actions: 0 }]));
  const activeByDay = new Map<string, Set<string>>();

  for (const u of users) {
    const row = daily.get(dayKey(u.createdAt));
    if (row) row.signups++;
  }

  // ---- activity
  const areaCount = new Map<string, number>();
  const heat = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  type Dev = Omit<DeviceUse, "lastAt"> & { last: Date };
  const perUser = new Map<string, { actions: number; logins: number; days: Set<string>; devices: Map<string, Dev>; last: Date | null }>();
  const userStat = (id: string) => {
    let s = perUser.get(id);
    if (!s) perUser.set(id, (s = { actions: 0, logins: 0, days: new Set(), devices: new Map(), last: null }));
    return s;
  };
  /** One device per app / browser + system (an app update isn't a new device); the newest label wins. */
  const addDevice = (userId: string, ua: string | null, at: Date, signIn: boolean, place?: DeviceUse["place"]) => {
    if (!ua) return;
    const d = parseClient(ua);
    if (d.client === "other") return; // scripts, health checks
    const key = `${d.client}|${d.kind}|${d.browser}|${d.os}`;
    const devices = userStat(userId).devices;
    const cur = devices.get(key);
    if (!cur) {
      devices.set(key, { label: d.label, short: d.short, client: d.client, kind: d.kind, signIns: signIn ? 1 : 0, last: at, place: place ?? null });
      return;
    }
    if (signIn) cur.signIns++;
    if (at >= cur.last) {
      cur.last = at;
      cur.label = d.label;
      if (place) cur.place = place;
    } else if (place && !cur.place) cur.place = place;
  };

  let logins = 0;
  let failed = 0;
  let actions = 0;
  for (const l of logs) {
    const day = dayKey(l.createdAt);
    const row = daily.get(day);
    if (!row) continue;
    if (l.action === "auth.login" || l.action === "auth.signup") {
      if (l.actor !== "admin") {
        row.logins++;
        logins++;
        userStat(l.userId).logins++;
        addDevice(l.userId, l.userAgent, l.createdAt, false);
      }
      continue;
    }
    if (l.action === "auth.login_failed" || l.action === "auth.login_blocked") {
      row.failed++;
      failed++;
      continue;
    }
    // People's own actions only: admin and system (e.g. clean-up) rows aren't usage.
    if (l.actor !== "user" || l.area === "auth") continue;
    row.actions++;
    actions++;
    areaCount.set(l.area, (areaCount.get(l.area) ?? 0) + 1);
    const ist = new Date(l.createdAt.getTime() + IST_MS);
    heat[(ist.getUTCDay() + 6) % 7][ist.getUTCHours()]++;
    const s = userStat(l.userId);
    s.actions++;
    s.days.add(day);
    if (!s.last || l.createdAt > s.last) s.last = l.createdAt;
    let set = activeByDay.get(day);
    if (!set) activeByDay.set(day, (set = new Set()));
    set.add(l.userId);
  }
  for (const s of sessions) addDevice(s.userId, s.userAgent, s.createdAt, true, s.country ? { country: s.country, region: s.region, city: s.city } : undefined);
  for (const [day, set] of activeByDay) {
    const row = daily.get(day);
    if (row) row.activeUsers = set.size;
  }

  // ---- areas: the 6 busiest by name, the rest as "Other"
  const areaTotalsAll = [...areaCount.entries()].sort((a, b) => b[1] - a[1]);
  const shownAreas = areaTotalsAll.slice(0, 6).map(([a]) => a);
  const areas = [...shownAreas.map(areaLabel), ...(areaTotalsAll.length > 6 ? ["Other"] : [])];
  const dailyAreasMap = new Map(dayList.map((d) => [d, Object.fromEntries([["date", d], ...areas.map((a) => [a, 0])]) as Record<string, number | string>]));
  for (const l of logs) {
    if (l.actor !== "user" || l.area === "auth" || /^auth\./.test(l.action)) continue;
    const row = dailyAreasMap.get(dayKey(l.createdAt));
    if (!row) continue;
    const name = shownAreas.includes(l.area) ? areaLabel(l.area) : "Other";
    row[name] = (row[name] as number) + 1;
  }

  // ---- devices, browsers, systems (people who signed in, by their devices)
  const kindUsers = new Map<DeviceKind, Set<string>>();
  const browserUsers = new Map<string, Set<string>>();
  const clientUsers = new Map<ClientApp, Set<string>>();
  const osUsers = new Map<string, Set<string>>();
  const deviceBuckets = new Map<string, number>([["1", 0], ["2", 0], ["3", 0], ["4+", 0]]);
  for (const [id, s] of perUser) {
    if (!s.devices.size) continue;
    for (const k of s.devices.keys()) {
      const [client, kind, browser, os] = k.split("|");
      const add = <K>(m: Map<K, Set<string>>, key: K) => (m.get(key) ?? m.set(key, new Set()).get(key)!).add(id);
      add(kindUsers, kind as DeviceKind);
      add(clientUsers, client as ClientApp);
      if (client === "web") add(browserUsers, browser);
      add(osUsers, os);
    }
    const n = s.devices.size;
    const b = n >= 4 ? "4+" : String(n);
    deviceBuckets.set(b, deviceBuckets.get(b)! + 1);
  }
  const bySize = <K>(m: Map<K, Set<string>>) => [...m.entries()].map(([k, v]) => [k, v.size] as const).sort((a, b) => b[1] - a[1]);

  const methodCount = new Map<string, number>();
  for (const s of sessions) {
    const m = s.method ?? "unknown";
    if (m === "admin" || m === "demo") continue;
    methodCount.set(m, (methodCount.get(m) ?? 0) + 1);
  }
  const METHOD_LABELS: Record<string, string> = { password: "Password", signup: "New sign-up", google: "Google", apple: "Apple", reset: "Password reset", unknown: "Email Login" };

  // ---- plans (now) and revenue
  const lastPlan = new Map<string, string | null>();
  for (const p of payments) if (p.userId) lastPlan.set(p.userId, p.plan);
  const planCount = new Map<string, number>([["Free", 0], ["General", 0], ["Business", 0], ["Ended", 0]]);
  for (const u of users) {
    const paid = u.paidUntil && u.paidUntil > now;
    const key = paid ? (lastPlan.get(u.id) === BUSINESS_PLAN_ID ? "Business" : "General") : u.paidUntil || u.trialEndedAt ? "Ended" : "Free";
    planCount.set(key, planCount.get(key)! + 1);
  }
  const months: string[] = [];
  const m0 = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1));
  for (let i = 0; i < 12; i++) months.push(new Date(Date.UTC(m0.getUTCFullYear(), m0.getUTCMonth() + i, 1)).toISOString().slice(0, 7));
  const revenue = new Map(months.map((m) => [m, { month: m, amount: 0, payments: 0 }]));
  let revenueInRange = 0;
  for (const p of payments) {
    if (p.provider !== "razorpay") continue; // admin-granted access isn't money
    const at = p.paidAt ?? p.createdAt;
    const r = revenue.get(dayKey(at).slice(0, 7));
    if (r) {
      r.amount += p.amount / 100;
      r.payments++;
    }
    if (at >= since && at < until) revenueInRange += p.amount / 100;
  }

  // ---- places: sign-ins in the range, and everyone's latest sign-in place
  const signInPlaces = byPlace(sessions.map((s) => ({ userId: s.userId, signIn: true, place: { country: s.country, region: s.region, city: s.city, lat: s.lat, lon: s.lon } })));
  const peoplePlaces = byPlace(
    users.map((u) => ({
      userId: u.id,
      signIn: false,
      place: { country: u.lastLoginCountry, region: u.lastLoginRegion, city: u.lastLoginCity, lat: u.lastLoginLat, lon: u.lastLoginLon },
    })),
  );

  // ---- people
  const byId = new Map(users.map((u) => [u.id, u]));
  const toUser = (id: string): InsightUser | null => {
    const u = byId.get(id);
    const s = perUser.get(id);
    if (!u || !s) return null;
    return {
      id,
      name: u.name,
      email: u.email,
      actions: s.actions,
      logins: s.logins,
      activeDays: s.days.size,
      devices: s.devices.size,
      deviceList: [...s.devices.values()]
        .sort((a, b) => b.last.getTime() - a.last.getTime())
        .map(({ last, ...d }) => ({ ...d, lastAt: last.toISOString() })),
      liveSessions: 0,
      lastSeen: (s.last ?? u.lastLoginAt)?.toISOString() ?? null,
    };
  };
  const list = (entries: [string, unknown][]) => entries.map(([id]) => toUser(id)).filter((x): x is InsightUser => !!x);

  const multi = [...perUser.entries()].filter(([, s]) => s.devices.size >= 2);
  // Active on the last day of the range (today, unless a custom range ends earlier).
  const todayActive = activeByDay.get(dayList[dayList.length - 1])?.size ?? 0;
  const activeIds = new Set([...perUser.entries()].filter(([, s]) => s.actions > 0 || s.logins > 0).map(([id]) => id));

  // Of the people on several devices, how many sessions are still signed in right now.
  const multiDevice = list(multi.sort((a, b) => b[1].devices.size - a[1].devices.size).slice(0, 20));
  if (multiDevice.length) {
    const live = await prisma.session.groupBy({
      by: ["userId"],
      where: { userId: { in: multiDevice.map((u) => u.id) }, expiresAt: { gt: new Date() }, viaAdmin: false },
      _count: { _all: true },
    });
    const count = new Map(live.map((r) => [r.userId, r._count._all]));
    for (const u of multiDevice) u.liveSessions = count.get(u.id) ?? 0;
  }

  return {
    days,
    from: dayList[0],
    to: dayList[dayList.length - 1],
    sampled: logs.length >= MAX_ROWS,
    kpis: {
      totalUsers: users.length,
      newUsers: [...daily.values()].reduce((s, r) => s + r.signups, 0),
      activeUsers: activeIds.size,
      activeToday: todayActive,
      logins,
      failedLogins: failed,
      actions,
      multiDeviceUsers: multi.length,
      paidUsers: planCount.get("General")! + planCount.get("Business")!,
      revenue: Math.round(revenueInRange * 100) / 100,
    },
    daily: [...daily.values()],
    areas,
    dailyAreas: [...dailyAreasMap.values()],
    areaTotals: [
      ...areaTotalsAll.slice(0, 6).map(([a, count]) => ({ area: areaLabel(a), count })),
      ...(areaTotalsAll.length > 6 ? [{ area: "Other", count: areaTotalsAll.slice(6).reduce((s, [, c]) => s + c, 0) }] : []),
    ],
    heatmap: heat,
    devices: (["Phone", "Computer", "Tablet", "Other"] as DeviceKind[]).map((kind) => ({ kind, users: kindUsers.get(kind)?.size ?? 0 })).filter((d) => d.users > 0),
    browsers: bySize(browserUsers).map(([name, users]) => ({ name, users })),
    systems: bySize(osUsers).map(([name, users]) => ({ name, users })),
    clients: bySize(clientUsers).map(([client, users]) => ({ client, users })),
    signInPlaces: signInPlaces.list,
    peoplePlaces: peoplePlaces.list,
    placesUnknown: { people: peoplePlaces.unknown.people, signIns: signInPlaces.unknown.signIns },
    methods: [...methodCount.entries()].sort((a, b) => b[1] - a[1]).map(([m, count]) => ({ method: METHOD_LABELS[m] ?? m, count })),
    deviceCounts: [...deviceBuckets.entries()].map(([devices, users]) => ({ devices, users })),
    plans: [...planCount.entries()].map(([plan, users]) => ({ plan, users })),
    revenueByMonth: [...revenue.values()].map((r) => ({ ...r, amount: Math.round(r.amount * 100) / 100 })),
    topActive: list(topN(perUser, 10, (s) => s.actions).filter(([, s]) => s.actions > 0)),
    topLogins: list(topN(perUser, 10, (s) => s.logins).filter(([, s]) => s.logins > 0)),
    multiDevice,
  };
}
