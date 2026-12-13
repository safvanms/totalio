import "server-only";
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "./db";
import { HttpError } from "./http";
import { hashPassword } from "./password";
import { cookieOptions, endSession, SESSION_COOKIE, sha256, startSession, type SessionUser } from "./auth";
import { purgeUser } from "./accounts";
import { loadSampleData } from "./sample-data";

/*
 * "Try the demo": sample data lives in a separate, temporary account, so a
 * real account's data is never replaced or mixed with it.
 *
 * Starting the demo parks the visitor's own session token in a second
 * HttpOnly cookie and signs the browser into a fresh demo account. Exiting
 * deletes the demo account with all its data and restores the parked
 * session. Demo accounts are also removed automatically after 24 hours.
 */
const RETURN_COOKIE = "totalio_return";
const DEMO_HOURS = 24;

async function purgeExpiredDemos() {
  const old = await prisma.user.findMany({
    where: { isDemo: true, createdAt: { lt: new Date(Date.now() - DEMO_HOURS * 3_600_000) } },
    select: { id: true },
    take: 50,
  });
  for (const { id } of old) await purgeUser(id).catch(() => {});
}

/** Returns the demo session token for the mobile app (which keeps its own token aside itself). */
export async function startDemo(user: SessionUser): Promise<string | undefined> {
  if (user.isDemo) throw new HttpError(409, "You're already in the demo.");
  await purgeExpiredDemos();

  const jar = await cookies();
  const ownToken = jar.get(SESSION_COOKIE)?.value;
  const demo = await prisma.user.create({
    data: {
      email: `demo-${randomBytes(9).toString("hex")}@demo.totalio.invalid`,
      name: "Demo",
      // Random password nobody knows: the demo can't be signed into directly.
      passwordHash: await hashPassword(randomBytes(24).toString("base64url")),
      isDemo: true,
    },
  });
  await loadSampleData(prisma, demo.id);

  if (ownToken) {
    // Same lifetime as the demo; the real session row itself is untouched.
    jar.set(RETURN_COOKIE, ownToken, cookieOptions(new Date(Date.now() + DEMO_HOURS * 3_600_000)));
  }
  return startSession(demo.id, { method: "demo" });
}

/** Deletes the demo account and puts the visitor back into their own account. */
export async function exitDemo(user: SessionUser): Promise<{ restored: boolean }> {
  if (!user.isDemo) throw new HttpError(409, "You're not in the demo.");
  await endSession();
  await purgeUser(user.id);

  const jar = await cookies();
  const token = jar.get(RETURN_COOKIE)?.value;
  jar.delete(RETURN_COOKIE);
  if (!token || token.length > 100) return { restored: false };
  const session = await prisma.session.findUnique({
    where: { tokenHash: sha256(token) },
    select: { expiresAt: true, user: { select: { suspended: true, isDemo: true } } },
  });
  if (!session || session.expiresAt.getTime() < Date.now() || session.user.suspended || session.user.isDemo) return { restored: false };
  jar.set(SESSION_COOKIE, token, cookieOptions(session.expiresAt));
  return { restored: true };
}

/** Sample data may only be loaded into an empty account or a demo account. */
export async function assertCanLoadSample(user: SessionUser) {
  if (user.isDemo) return;
  const [cats, exps, cash] = await Promise.all([
    prisma.category.count({ where: { userId: user.id } }),
    prisma.expense.count({ where: { userId: user.id } }),
    prisma.cashEntry.count({ where: { userId: user.id } }),
  ]);
  if (cats || exps || cash) {
    throw new HttpError(409, "Sample data can only be loaded into an empty account. Use “Try the demo” to explore it without touching your data.");
  }
}
