import "server-only";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { notFound } from "./http";
import type { AdminAuditEntry, AdminAuditPage, AdminSiteLogEntry, AdminSiteLogPage } from "@/lib/admin-types";

const IS_POSTGRES = /^postgres(ql)?:\/\//.test(process.env.DATABASE_URL ?? "");

const querySchema = z.object({
  area: z.enum(["all", "expense", "cash", "category", "budget", "settings", "data", "auth", "account", "admin", "system"]).default("all"),
  actor: z.enum(["all", "user", "admin", "system"]).default("all"),
  q: z.string().trim().max(120).optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  cursor: z.string().max(64).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

function whereOf(userId: string | null, q: z.output<typeof querySchema>): Prisma.AuditLogWhereInput {
  const where: Prisma.AuditLogWhereInput = userId ? { userId } : {};
  // "Sign-in & security" covers both sign-in events and account changes.
  if (q.area !== "all") where.area = q.area === "auth" ? { in: ["auth", "account"] } : q.area;
  if (q.actor !== "all") where.actor = q.actor;
  if (q.q) where.summary = IS_POSTGRES ? ({ contains: q.q, mode: "insensitive" } as Prisma.StringFilter) : { contains: q.q };
  if (q.from || q.to) {
    where.createdAt = {
      ...(q.from ? { gte: new Date(`${q.from}T00:00:00.000Z`) } : {}),
      ...(q.to ? { lt: new Date(new Date(`${q.to}T00:00:00.000Z`).getTime() + 86_400_000) } : {}),
    };
  }
  return where;
}

function toEntry(r: Prisma.AuditLogGetPayload<object>): AdminAuditEntry {
  let details: Record<string, unknown> | null = null;
  try {
    details = r.details ? JSON.parse(r.details) : null;
  } catch {
    details = { raw: r.details };
  }
  return {
    id: r.id,
    actor: r.actor as AdminAuditEntry["actor"],
    action: r.action,
    area: r.area as AdminAuditEntry["area"],
    summary: r.summary,
    details,
    ip: r.ip,
    userAgent: r.userAgent,
    createdAt: r.createdAt.toISOString(),
  };
}

/** Newest first, paged with a cursor. */
export async function listAudit(userId: string, params: Record<string, string | undefined>): Promise<AdminAuditPage> {
  if (!(await prisma.user.findUnique({ where: { id: userId }, select: { id: true } }))) throw notFound("User");
  const q = querySchema.parse(params);
  const where = whereOf(userId, q);
  const [rows, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: q.limit + 1,
      ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
    }),
    prisma.auditLog.count({ where }),
  ]);
  const more = rows.length > q.limit;
  const items = rows.slice(0, q.limit).map(toEntry);
  return { items, nextCursor: more ? items[items.length - 1].id : null, total };
}

/** "yyyy-MM-dd HH:mm:ss" in India time (UTC+5:30), for the CSV downloads. */
const istTime = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().replace("T", " ").slice(0, 19);

const csvCell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : typeof v === "string" ? v : JSON.stringify(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Every matching row as CSV (for the "Download" button). */
export async function auditCsv(userId: string, params: Record<string, string | undefined>): Promise<string> {
  if (!(await prisma.user.findUnique({ where: { id: userId }, select: { id: true } }))) throw notFound("User");
  const q = querySchema.parse({ ...params, cursor: undefined, limit: 1 });
  const rows = await prisma.auditLog.findMany({ where: whereOf(userId, q), orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 50_000 });
  const head = ["Time (IST)", "By", "Area", "Action", "What happened", "Details", "IP address", "Device"];
  const lines = rows.map((r) => [istTime(r.createdAt), r.actor, r.area, r.action, r.summary, r.details ?? "", r.ip ?? "", r.userAgent ?? ""].map(csvCell).join(","));
  return "﻿" + [head.join(","), ...lines].join("\r\n");
}

/* Complete logs (Admin → Site → Complete logs): every account's activity, for inspecting a problem. */

/** How far back the complete logs reach, and the longest download: the latest 3 months. */
export const SITE_LOG_DAYS = 92;
const DAY_MS = 86_400_000;
const userBrief = { select: { name: true, email: true } } as const;
/** The page also shows amounts in the person's own currency. */
const userWithCurrency = { select: { name: true, email: true, setting: { select: { currency: true } } } } as const;

/** The filters, with the date range clamped to the latest 3 months. */
function siteLogWhere(params: Record<string, string | undefined>, extra: Partial<z.input<typeof querySchema>> = {}) {
  const q = querySchema.parse({ ...params, ...extra });
  const where = whereOf(null, { ...q, q: undefined });
  const oldest = new Date(Date.now() - SITE_LOG_DAYS * DAY_MS);
  const range = (where.createdAt ?? {}) as Prisma.DateTimeFilter;
  // The page sends exact instants (the admin's own midnight) as since/until; from/to are UTC days.
  const at = (v: string | undefined) => (v && !Number.isNaN(Date.parse(v)) ? new Date(v) : undefined);
  const since = at(params.since);
  const until = at(params.until);
  if (since) range.gte = since;
  if (until) range.lt = until;
  const gte = range.gte instanceof Date && range.gte > oldest ? range.gte : oldest;
  where.createdAt = { ...range, gte };
  if (q.q) {
    const text = (IS_POSTGRES ? { contains: q.q, mode: "insensitive" } : { contains: q.q }) as Prisma.StringFilter;
    // Search what happened, or whose account it was (name or email).
    where.OR = [{ summary: text }, { user: { email: text } }, { user: { name: text } }];
  }
  return { q, where };
}

type LogRow = Prisma.AuditLogGetPayload<{ include: { user: typeof userBrief } }>;
type PageRow = Prisma.AuditLogGetPayload<{ include: { user: typeof userWithCurrency } }>;
const toSiteEntry = (r: PageRow): AdminSiteLogEntry => ({
  ...toEntry(r),
  userId: r.userId,
  userName: r.user.name,
  userEmail: r.user.email,
  currency: r.user.setting?.currency ?? "INR",
});

/** Every account's activity, newest first, paged with a cursor. */
export async function listSiteLogs(params: Record<string, string | undefined>): Promise<AdminSiteLogPage> {
  const { q, where } = siteLogWhere(params);
  const [rows, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      include: { user: userWithCurrency },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: q.limit + 1,
      ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
    }),
    prisma.auditLog.count({ where }),
  ]);
  const more = rows.length > q.limit;
  const items = rows.slice(0, q.limit).map(toSiteEntry);
  return { items, nextCursor: more ? items[items.length - 1].id : null, total, oldest: new Date(Date.now() - SITE_LOG_DAYS * DAY_MS).toISOString() };
}

/** Rows a single download holds at most. */
const SITE_LOG_MAX_ROWS = 200_000;
const BATCH = 2_000;

/**
 * The complete logs for the chosen time frame (within the latest 3 months) as CSV, streamed in
 * batches of 2,000 rows so a large download never sits in memory or hits a response-size limit.
 */
export function siteLogsCsvStream(params: Record<string, string | undefined>): ReadableStream<Uint8Array> {
  const { where } = siteLogWhere(params, { cursor: undefined, limit: 1 });
  const enc = new TextEncoder();
  const head = ["Time (IST)", "User", "Email", "User ID", "By", "Area", "Action", "What happened", "Details", "IP address", "Device"];
  let cursor: string | null = null;
  let sent = 0;
  let started = false;
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        if (!started) {
          started = true;
          controller.enqueue(enc.encode("\uFEFF" + head.join(",") + "\r\n"));
          return;
        }
        const take = Math.min(BATCH, SITE_LOG_MAX_ROWS - sent);
        const rows: LogRow[] = take > 0
          ? await prisma.auditLog.findMany({
              where,
              include: { user: userBrief },
              orderBy: [{ createdAt: "desc" }, { id: "desc" }],
              take,
              ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
            })
          : [];
        if (rows.length) {
          sent += rows.length;
          cursor = rows[rows.length - 1].id;
          const lines = rows.map((r) =>
            [istTime(r.createdAt), r.user.name, r.user.email, r.userId, r.actor, r.area, r.action, r.summary, r.details ?? "", r.ip ?? "", r.userAgent ?? ""]
              .map(csvCell)
              .join(","),
          );
          controller.enqueue(enc.encode(lines.join("\r\n") + "\r\n"));
        }
        if (rows.length < take || take === 0) {
          if (sent >= SITE_LOG_MAX_ROWS) controller.enqueue(enc.encode(csvCell(`Stopped at ${SITE_LOG_MAX_ROWS.toLocaleString("en-IN")} rows: pick a shorter time frame for the rest.`) + "\r\n"));
          controller.close();
        }
      } catch (e) {
        controller.error(e);
      }
    },
  });
}
