import "server-only";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { notFound } from "./http";
import type { AdminAuditEntry, AdminAuditPage } from "@/lib/admin-types";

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

function whereOf(userId: string, q: z.output<typeof querySchema>): Prisma.AuditLogWhereInput {
  const where: Prisma.AuditLogWhereInput = { userId };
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

const csvCell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : typeof v === "string" ? v : JSON.stringify(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Every matching row as CSV (for the "Download" button). */
export async function auditCsv(userId: string, params: Record<string, string | undefined>): Promise<string> {
  if (!(await prisma.user.findUnique({ where: { id: userId }, select: { id: true } }))) throw notFound("User");
  const q = querySchema.parse({ ...params, cursor: undefined, limit: 1 });
  const rows = await prisma.auditLog.findMany({ where: whereOf(userId, q), orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 50_000 });
  const head = ["Time (UTC)", "By", "Area", "Action", "What happened", "Details", "IP address", "Device"];
  const lines = rows.map((r) => [r.createdAt.toISOString().replace("T", " ").slice(0, 19), r.actor, r.area, r.action, r.summary, r.details ?? "", r.ip ?? "", r.userAgent ?? ""].map(csvCell).join(","));
  return "﻿" + [head.join(","), ...lines].join("\r\n");
}
