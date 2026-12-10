import { prisma } from "@/lib/server/db";
import { HttpError } from "@/lib/server/http";
import { BUSINESS_PLAN_ID } from "@/lib/plans";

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

export type DeviceKind = "Phone" | "Tablet" | "Computer" | "Other";

export interface InsightUser {
  id: string;
  name: string;
  email: string;
  actions: number;
  logins: number;
  activeDays: number;
  devices: number;
  deviceList: string[];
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
  browsers: { name: string; users: number }[];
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

function parseDevice(ua: string | null): { kind: DeviceKind; browser: string; os: string; label: string } {
  if (!ua) return { kind: "Other", browser: "Unknown", os: "Unknown", label: "Unknown device" };
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\/|Opera/.test(ua)
      ? "Opera"
      : /SamsungBrowser/.test(ua)
        ? "Samsung Internet"
        : /Firefox\/|FxiOS/.test(ua)
          ? "Firefox"
          : /CriOS|Chrome\//.test(ua)
            ? "Chrome"
            : /Safari\//.test(ua)
              ? "Safari"
              : "Other";
  const os = /iPhone/.test(ua)
    ? "iOS"
    : /iPad/.test(ua)
      ? "iPadOS"
      : /Android/.test(ua)
        ? "Android"
        : /Windows/.test(ua)
          ? "Windows"
          : /Mac OS X|Macintosh/.test(ua)
            ? "macOS"
            : /CrOS/.test(ua)
              ? "ChromeOS"
              : /Linux/.test(ua)
                ? "Linux"
                : "Other";
  const kind: DeviceKind = /iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua))
    ? "Tablet"
    : /iPhone|Mobile|Android/.test(ua)
      ? "Phone"
      : /Windows|Macintosh|Mac OS X|Linux|CrOS/.test(ua)
        ? "Computer"
        : "Other";
  return { kind, browser, os, label: `${browser} on ${os}` };
}

function topN<T>(map: Map<string, T>, n: number, by: (v: T) => number) {
  return [...map.entries()].sort((a, b) => by(b[1]) - by(a[1])).slice(0, n);
}

/**
 * The range: the last `days` days (today included, 1 = today only), or a custom
 * from–to pair of India-time dates ("yyyy-MM-dd"), both ends included.
 */
export async function getInsights(range: { days?: number; from?: string | null; to?: string | null }): Promise<Insights> {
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
  const days = Math.round((toMs - fromMs) / DAY_MS) + 1;
  // IST midnight at the start of the first day, and at the end of the last day.
  const fromIst = new Date(fromMs);
  const since = new Date(fromMs - IST_MS);
  const until = new Date(toMs + DAY_MS - IST_MS);

  const realUser = { isDemo: false };
  const [users, logs, sessions, payments] = await Promise.all([
    prisma.user.findMany({
      where: realUser,
      select: { id: true, name: true, email: true, createdAt: true, lastLoginAt: true, paidUntil: true, trialEndedAt: true },
    }),
    prisma.auditLog.findMany({
      where: { createdAt: { gte: since, lt: until }, user: realUser },
      select: { userId: true, actor: true, action: true, area: true, userAgent: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: MAX_ROWS,
    }),
    prisma.session.findMany({
      where: { createdAt: { gte: since, lt: until }, viaAdmin: false, user: realUser },
      select: { userId: true, userAgent: true, method: true },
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
  const perUser = new Map<string, { actions: number; logins: number; days: Set<string>; devices: Map<string, string>; last: Date | null }>();
  const userStat = (id: string) => {
    let s = perUser.get(id);
    if (!s) perUser.set(id, (s = { actions: 0, logins: 0, days: new Set(), devices: new Map(), last: null }));
    return s;
  };
  const addDevice = (userId: string, ua: string | null) => {
    if (!ua) return;
    const d = parseDevice(ua);
    if (d.kind === "Other" && d.browser === "Other") return; // scripts, health checks
    userStat(userId).devices.set(`${d.kind}|${d.browser}|${d.os}`, d.label);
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
        addDevice(l.userId, l.userAgent);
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
  for (const s of sessions) addDevice(s.userId, s.userAgent);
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
  const osUsers = new Map<string, Set<string>>();
  const deviceBuckets = new Map<string, number>([["1", 0], ["2", 0], ["3", 0], ["4+", 0]]);
  for (const [id, s] of perUser) {
    if (!s.devices.size) continue;
    for (const k of s.devices.keys()) {
      const [kind, browser, os] = k.split("|");
      const add = <K>(m: Map<K, Set<string>>, key: K) => (m.get(key) ?? m.set(key, new Set()).get(key)!).add(id);
      add(kindUsers, kind as DeviceKind);
      add(browserUsers, browser);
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
      deviceList: [...new Set(s.devices.values())],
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
    methods: [...methodCount.entries()].sort((a, b) => b[1] - a[1]).map(([m, count]) => ({ method: METHOD_LABELS[m] ?? m, count })),
    deviceCounts: [...deviceBuckets.entries()].map(([devices, users]) => ({ devices, users })),
    plans: [...planCount.entries()].map(([plan, users]) => ({ plan, users })),
    revenueByMonth: [...revenue.values()].map((r) => ({ ...r, amount: Math.round(r.amount * 100) / 100 })),
    topActive: list(topN(perUser, 10, (s) => s.actions).filter(([, s]) => s.actions > 0)),
    topLogins: list(topN(perUser, 10, (s) => s.logins).filter(([, s]) => s.logins > 0)),
    multiDevice,
  };
}
