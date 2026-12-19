import "server-only";
import { prisma } from "./db";
import { audit } from "./audit";
import { businessProfileSchema } from "@/lib/validation";
import type { BusinessProfile } from "@/lib/types";

/** The Credit Book company details, or null when none are saved yet. */
export async function getBusinessProfile(userId: string): Promise<BusinessProfile | null> {
  const row = await prisma.setting.findUnique({ where: { userId }, select: { business: true } });
  if (!row) return null;
  try {
    const v = businessProfileSchema.safeParse(JSON.parse(row.business));
    return v.success ? { name: v.data.name, biller: v.data.biller ?? null, phone: v.data.phone ?? null } : null;
  } catch {
    return null;
  }
}

export async function saveBusinessProfile(userId: string, input: unknown): Promise<BusinessProfile> {
  const v = businessProfileSchema.parse(input);
  const profile: BusinessProfile = { name: v.name, biller: v.biller ?? null, phone: v.phone ?? null };
  const business = JSON.stringify(profile);
  const had = await getBusinessProfile(userId);
  await prisma.setting.upsert({ where: { userId }, create: { userId, business }, update: { business } });
  await audit({ userId, action: "settings.update", summary: had ? "Edited the Credit Book company details" : "Added the Credit Book company details" });
  return profile;
}
