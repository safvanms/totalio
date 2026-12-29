import "server-only";
import { headers } from "next/headers";
import { prisma } from "./db";
import { getCurrentUser } from "./auth";
import { formatDateKey } from "@/lib/dates";
import { storedUserAgent } from "@/lib/client-device";
import { formatMoney } from "@/lib/money";

/*
 * Audit log: one row per thing that happened in an account (expenses, money
 * added, categories, settings, sign-ins, admin actions...), with who did it,
 * when, and from which IP/device. Shown to the admin on the user's page.
 *
 *  - Never stores passwords, tokens or other secrets.
 *  - Writing a log line never makes the action itself fail.
 *  - Rows older than 13 months are deleted with the rest of the old data.
 */

export type AuditActor = "user" | "admin" | "system";

export interface AuditChange {
  field: string;
  from: unknown;
  to: unknown;
}

export interface AuditEntry {
  userId: string;
  /** "<area>.<verb>", e.g. "expense.create" */
  action: string;
  summary: string;
  entityId?: string | null;
  details?: Record<string, unknown> | null;
  /** Defaults to "admin" when the admin opened this account, else "user". */
  actor?: AuditActor;
}

async function requestMeta(): Promise<{ ip: string | null; userAgent: string | null }> {
  try {
    const h = await headers();
    const ip = (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "").trim().slice(0, 64) || null;
    return { ip, userAgent: storedUserAgent(h) };
  } catch {
    return { ip: null, userAgent: null }; // outside a request
  }
}

async function defaultActor(): Promise<AuditActor> {
  try {
    return (await getCurrentUser())?.viaAdmin ? "admin" : "user";
  } catch {
    return "user";
  }
}

export async function audit(entries: AuditEntry | AuditEntry[]): Promise<void> {
  const list = (Array.isArray(entries) ? entries : [entries]).filter(Boolean);
  if (!list.length) return;
  try {
    const [meta, actor] = await Promise.all([requestMeta(), list.every((e) => e.actor) ? Promise.resolve("user" as const) : defaultActor()]);
    await prisma.auditLog.createMany({
      data: list.map((e) => ({
        userId: e.userId,
        actor: e.actor ?? actor,
        action: e.action,
        area: e.action.split(".")[0],
        entityId: e.entityId ?? null,
        summary: e.summary.slice(0, 500),
        details: e.details ? JSON.stringify(e.details) : null,
        ip: e.actor === "system" ? null : meta.ip,
        userAgent: e.actor === "system" ? null : meta.userAgent,
      })),
    });
  } catch (err) {
    console.error("[audit] could not write log:", (err as Error).message);
  }
}

/** Field-by-field differences between two snapshots (same keys). */
export function diff<T extends Record<string, unknown>>(before: T, after: T): AuditChange[] {
  const out: AuditChange[] = [];
  for (const key of Object.keys({ ...before, ...after })) {
    const a = before[key] ?? null;
    const b = after[key] ?? null;
    if (JSON.stringify(a) !== JSON.stringify(b)) out.push({ field: key, from: a, to: b });
  }
  return out;
}

/* Readable values for summaries ------------------------------------- */

export async function currencyOf(userId: string): Promise<string> {
  const s = await prisma.setting.findUnique({ where: { userId }, select: { currency: true } }).catch(() => null);
  return s?.currency ?? "INR";
}

export const fmtMoney = (n: number, currency: string) => formatMoney(n, currency);
export const fmtDay = (key: string) => formatDateKey(key, "dd MMM yyyy");
export const quote = (s: string) => `“${s.length > 60 ? `${s.slice(0, 57)}…` : s}”`;
