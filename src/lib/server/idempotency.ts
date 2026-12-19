import "server-only";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "./db";

/*
 * "Save once", even when the app sends a save twice.
 *
 * The website and the phone app retry a save when the connection drops or the
 * server is briefly unavailable. They send the same `Idempotency-Key` header on
 * every try of one save. The first request with a key runs and its answer is kept;
 * a repeat gets that answer back (or waits for it, if the first is still running)
 * instead of adding the expense a second time.
 *
 * A failed request (an error thrown, or a 5xx) frees its key, so the retry runs for real.
 * If this table can't be used at all, the request simply runs: saving is never blocked by it.
 */

const KEEP_MS = 24 * 3_600_000;
/** How long a repeat waits for the first request to finish. */
const WAIT_MS = 15_000;
/** A key still "running" after this long belongs to a request that died (e.g. a timed-out function). */
const ABANDONED_MS = 5 * 60_000;
const MAX_BODY = 512 * 1024;

const WRITE = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let lastCleanup = 0;
function cleanupSometimes() {
  if (Date.now() - lastCleanup < 3_600_000) return;
  lastCleanup = Date.now();
  prisma.idempotencyKey.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - KEEP_MS) } } }).catch(() => {});
}

const replay = (status: number, body: string | null) =>
  new Response(body ?? null, { status, headers: { "Content-Type": "application/json", "Idempotent-Replay": "true" } });

export async function withIdempotency(req: Request, userId: string, run: () => Promise<Response>, again = true): Promise<Response> {
  const key = req.headers.get("idempotency-key")?.trim();
  if (!key || key.length > 100 || !WRITE.has(req.method)) return run();
  const id = `${userId}:${key}`;
  cleanupSometimes();

  try {
    await prisma.idempotencyKey.create({ data: { id, userId } });
  } catch (e) {
    if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) return run(); // table unusable: just run
    // Seen before: hand back the first answer, waiting while it's still running.
    const until = Date.now() + WAIT_MS;
    for (;;) {
      const row = await prisma.idempotencyKey.findUnique({ where: { id } }).catch(() => null);
      if (!row) return again ? withIdempotency(req, userId, run, false) : run(); // the first one failed: run now
      if (row.status !== null) return replay(row.status, row.body);
      if (Date.now() - row.createdAt.getTime() > ABANDONED_MS) {
        await prisma.idempotencyKey.delete({ where: { id } }).catch(() => {});
        return again ? withIdempotency(req, userId, run, false) : run();
      }
      if (Date.now() > until) {
        return NextResponse.json({ error: "Your last change is still being saved. Refresh in a moment to see it." }, { status: 409 });
      }
      await sleep(500);
    }
  }

  const release = () => prisma.idempotencyKey.delete({ where: { id } }).catch(() => {});
  let res: Response;
  try {
    res = await run();
  } catch (e) {
    await release();
    throw e;
  }
  const type = res.headers.get("Content-Type") ?? "";
  if (res.status >= 500 || res.headers.has("Set-Cookie") || (type && !type.includes("json"))) {
    await release(); // failed (retry runs again), or an answer that can't be replayed (cookies, files)
    return res;
  }
  try {
    const body = await res.clone().text();
    if (body.length > MAX_BODY) await release();
    else await prisma.idempotencyKey.update({ where: { id }, data: { status: res.status, body } });
  } catch {
    await release();
  }
  return res;
}
