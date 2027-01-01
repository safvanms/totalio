import { NextResponse, after } from "next/server";
import { ZodError } from "zod";
import { Prisma } from "@prisma/client";
import { isTransientDbError } from "./db-errors";
import { SERVER_BUSY, SERVER_ERROR } from "@/lib/server-status";
import { routeLabel, usageSaveDue, usageSaveSkipped, withUsageLabel } from "./db-usage";

export class HttpError extends Error {
  status: number;
  details?: unknown;
  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const notFound = (what = "Resource") => new HttpError(404, `${what} not found`);
export const badRequest = (msg: string, details?: unknown) => new HttpError(400, msg, details);
export const conflict = (msg: string, details?: unknown) => new HttpError(409, msg, details);

export function json<T>(data: T, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

type Handler<C> = (req: Request, ctx: C) => Promise<Response>;

/**
 * CSRF defence for cookie-authenticated requests: a browser always sends
 * Origin on cross-site POST/PUT/PATCH/DELETE, so reject any whose origin
 * isn't this site. (SameSite=Lax cookies are the first line of defence.)
 */
function assertSameOrigin(req: Request) {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return;
  const origin = req.headers.get("origin");
  if (!origin) return; // non-browser clients
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  let originHost: string | null = null;
  try {
    originHost = new URL(origin).host;
  } catch {
    /* malformed */
  }
  if (!host || originHost !== host) throw new HttpError(403, "Cross-site request blocked.");
}

let lastDueCheck = 0;
/**
 * The admin's scheduled app notifications go out after API requests: at most once a
 * minute per server instance, after the response (Vercel's free cron runs only daily).
 */
function sendDuePushesSoon() {
  const now = Date.now();
  if (now - lastDueCheck < 60_000 || process.env.NODE_ENV === "test") return;
  lastDueCheck = now;
  try {
    // Counted on its own line in the database-use numbers, not under the request it followed.
    after(() => withUsageLabel("Scheduled notifications check", async () => (await import("./push-broadcast")).runDuePushes()));
  } catch {
    /* outside a request */
  }
}

/** Saves this server's database-call counts now and then, after the response (db-usage.ts). */
function saveUsageSoon() {
  const job = usageSaveDue();
  if (!job) return;
  try {
    after(job);
  } catch {
    usageSaveSkipped(); // outside a request
  }
}

/** Wraps a route handler with uniform error -> JSON translation. */
export function route<C = unknown>(fn: Handler<C>): Handler<C> {
  // The database calls this request makes are counted under its feature (db-usage.ts).
  return (req, ctx) => withUsageLabel(routeLabel(req), () => handle(req, ctx));
  async function handle(req: Request, ctx: C): Promise<Response> {
    sendDuePushesSoon();
    saveUsageSoon();
    try {
      assertSameOrigin(req);
      // Emergency mode (admin › Site) closes the API; loaded only here so http.ts stays light.
      const { assertNoEmergency } = await import("./site-controls");
      await assertNoEmergency(req);
      return await fn(req, ctx);
    } catch (e) {
      if (e instanceof HttpError) {
        return NextResponse.json({ error: e.message, details: e.details }, { status: e.status });
      }
      if (e instanceof ZodError) {
        const first = e.issues[0];
        const path = first?.path.join(".");
        return NextResponse.json(
          { error: first ? `${path ? `${path}: ` : ""}${first.message}` : "Invalid input", details: e.flatten() },
          { status: 400 },
        );
      }
      if (e instanceof Prisma.PrismaClientKnownRequestError) {
        if (e.code === "P2025") return NextResponse.json({ error: "Record not found" }, { status: 404 });
        if (e.code === "P2003") {
          return NextResponse.json(
            { error: "This record is referenced by another record and can't be changed." },
            { status: 409 },
          );
        }
      }
      if (e instanceof SyntaxError) return NextResponse.json({ error: "Malformed JSON body" }, { status: 400 });
      // The database is busy, waking up or briefly unreachable (db.ts already retried): say so
      // plainly and ask to wait, instead of a vague error. The apps retry a 503 by themselves.
      if (isTransientDbError(e, true)) {
        console.error("[api] database unavailable:", (e as Error)?.message?.split("\n").pop()?.slice(0, 200));
        return NextResponse.json({ error: SERVER_BUSY, details: { server: "busy" } }, { status: 503, headers: { "Retry-After": "5" } });
      }
      console.error(e);
      return NextResponse.json({ error: SERVER_ERROR }, { status: 500 });
    }
  }
}

export async function readJson(req: Request): Promise<unknown> {
  const text = await req.text();
  if (!text) throw badRequest("Request body is empty");
  return JSON.parse(text);
}
