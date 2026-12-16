import "server-only";
import { headers } from "next/headers";
import { z } from "zod";
import { prisma } from "./db";
import { sha256 } from "./auth";
import { HttpError } from "./http";
import { emailSchema } from "@/lib/validation";

/*
 * Mobile-app waitlist (homepage). Stores only the email, the phone type they
 * picked and a hash of their IP (to limit sign-ups per hour). Used only to
 * tell these people when the app is out.
 */

export const WAITLIST_PLATFORMS = ["android", "ios", "any"] as const;
const PER_IP_PER_HOUR = 5;

const joinSchema = z.object({ email: emailSchema, platform: z.enum(WAITLIST_PLATFORMS).default("any") });

async function ipHash(): Promise<string> {
  const h = await headers();
  const ip = (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "local").trim().slice(0, 64) || "local";
  return sha256(`waitlist:${ip}`);
}

/** Adds the email (or updates its phone type). Joining twice is not an error. */
export async function joinWaitlist(input: unknown): Promise<void> {
  const { email, platform } = joinSchema.parse(input);
  const hash = await ipHash();
  const hourAgo = new Date(Date.now() - 3_600_000);
  if ((await prisma.appWaitlist.count({ where: { ipHash: hash, createdAt: { gte: hourAgo } } })) >= PER_IP_PER_HOUR) {
    throw new HttpError(429, "Too many sign-ups from this network. Please try again in an hour.");
  }
  await prisma.appWaitlist.upsert({ where: { email }, create: { email, platform, ipHash: hash }, update: { platform } });
}

export interface WaitlistSummary {
  total: number;
  android: number;
  ios: number;
  any: number;
  latest: { email: string; platform: string; createdAt: string }[];
}

export async function waitlistSummary(): Promise<WaitlistSummary> {
  const [groups, latest] = await Promise.all([
    prisma.appWaitlist.groupBy({ by: ["platform"], _count: { _all: true } }),
    prisma.appWaitlist.findMany({ orderBy: { createdAt: "desc" }, take: 5, select: { email: true, platform: true, createdAt: true } }),
  ]);
  const n = (p: string) => groups.find((g) => g.platform === p)?._count._all ?? 0;
  return {
    total: groups.reduce((s, g) => s + g._count._all, 0),
    android: n("android"),
    ios: n("ios"),
    any: n("any"),
    latest: latest.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
  };
}

const csvCell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/** Every entry as CSV (email, phone, joined), oldest first. */
export async function waitlistCsv(): Promise<string> {
  const rows = await prisma.appWaitlist.findMany({ orderBy: { createdAt: "asc" }, select: { email: true, platform: true, createdAt: true } });
  return ["email,phone,joined", ...rows.map((r) => [r.email, r.platform, r.createdAt.toISOString()].map(csvCell).join(","))].join("\n");
}
