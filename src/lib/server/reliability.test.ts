import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";

/* Retries and "save once": src/lib/retry-policy.ts, src/lib/server/db.ts, src/lib/server/idempotency.ts */

vi.mock("server-only", () => ({}));

// An in-memory IdempotencyKey table standing in for the database.
const rows = new Map<string, { id: string; userId: string; status: number | null; body: string | null; createdAt: Date }>();
const dup = () => new Prisma.PrismaClientKnownRequestError("Unique constraint failed", { code: "P2002", clientVersion: "test" });
vi.mock("./db", () => ({
  prisma: {
    idempotencyKey: {
      create: async ({ data }: { data: { id: string; userId: string } }) => {
        if (rows.has(data.id)) throw dup();
        const r = { ...data, status: null, body: null, createdAt: new Date() };
        rows.set(data.id, r);
        return r;
      },
      findUnique: async ({ where }: { where: { id: string } }) => rows.get(where.id) ?? null,
      update: async ({ where, data }: { where: { id: string }; data: { status: number; body: string } }) => {
        const r = rows.get(where.id)!;
        Object.assign(r, data);
        return r;
      },
      delete: async ({ where }: { where: { id: string } }) => rows.delete(where.id),
      deleteMany: async () => ({ count: 0 }),
    },
  },
}));

const { withIdempotency } = await import("./idempotency");
const { canRetryWrite, retryStatus, newIdempotencyKey } = await import("@/lib/retry-policy");

const post = (key?: string) => new Request("https://x.test/api/expenses", { method: "POST", headers: key ? { "Idempotency-Key": key } : {} });
const json = (body: unknown, status = 201) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("save once (Idempotency-Key)", () => {
  beforeEach(() => rows.clear());

  it("runs a save once and replays its answer to a repeat", async () => {
    let runs = 0;
    const run = async () => json({ id: `e${++runs}` });
    const a = await withIdempotency(post("k1"), "u1", run);
    const b = await withIdempotency(post("k1"), "u1", run);
    expect(runs).toBe(1);
    expect(await a.json()).toEqual({ id: "e1" });
    expect(b.status).toBe(201);
    expect(await b.json()).toEqual({ id: "e1" });
    expect(b.headers.get("Idempotent-Replay")).toBe("true");
  });

  it("keeps keys per account, and runs requests without a key as usual", async () => {
    let runs = 0;
    const run = async () => json({ n: ++runs });
    await withIdempotency(post("same"), "u1", run);
    await withIdempotency(post("same"), "u2", run);
    await withIdempotency(post(), "u1", run);
    await withIdempotency(post(), "u1", run);
    expect(runs).toBe(4);
  });

  it("frees the key when the save fails, so the retry really runs", async () => {
    let runs = 0;
    const r1 = await withIdempotency(post("k2"), "u1", async () => (++runs, json({ error: "db" }, 500)));
    expect(r1.status).toBe(500);
    await expect(withIdempotency(post("k2"), "u1", async () => (++runs, Promise.reject(new Error("boom"))))).rejects.toThrow("boom");
    const r3 = await withIdempotency(post("k2"), "u1", async () => (++runs, json({ ok: true })));
    expect(r3.status).toBe(201);
    expect(runs).toBe(3);
  });

  it("makes a repeat wait for a first try that is still running", async () => {
    let release!: () => void;
    let runs = 0;
    const first = withIdempotency(post("k3"), "u1", async () => {
      runs++;
      await new Promise<void>((r) => (release = r));
      return json({ id: "slow" });
    });
    await new Promise((r) => setTimeout(r, 10));
    const second = withIdempotency(post("k3"), "u1", async () => (++runs, json({ id: "dup" })));
    setTimeout(() => release(), 50);
    const [a, b] = await Promise.all([first, second]);
    expect(runs).toBe(1);
    expect(await a.json()).toEqual({ id: "slow" });
    expect(await b.json()).toEqual({ id: "slow" });
  });
});

describe("retry policy", () => {
  it("retries saves except sign-in, admin and public endpoints", () => {
    expect(canRetryWrite("/api/expenses")).toBe(true);
    expect(canRetryWrite("https://totalio.in/api/categories/abc")).toBe(true);
    expect(canRetryWrite("/api/auth/login")).toBe(false);
    expect(canRetryWrite("/api/admin/users")).toBe(false);
    expect(canRetryWrite("/api/waitlist")).toBe(false);
    expect(canRetryWrite("/api/devices")).toBe(false);
  });

  it("retries gateway errors always, and a 500 only for reads", () => {
    for (const s of [502, 503, 504]) expect(retryStatus(s, true)).toBe(true);
    expect(retryStatus(500, false)).toBe(true);
    expect(retryStatus(500, true)).toBe(false);
    expect(retryStatus(400, false)).toBe(false);
    expect(retryStatus(409, true)).toBe(false);
  });

  it("makes distinct keys", () => {
    expect(newIdempotencyKey()).not.toBe(newIdempotencyKey());
  });
});

describe("database hardening", async () => {
  const { hardenUrl, pooledUrl, isTransientDbError } = await vi.importActual<typeof import("./db")>("./db");

  it("moves the app from the Prisma Postgres direct address to the pooled one, same credentials", () => {
    const u = new URL(pooledUrl("postgres://user1:secret@db.prisma.io:5432/postgres?sslmode=require"));
    expect(u.hostname).toBe("pooled.db.prisma.io");
    expect([u.username, u.password, u.port, u.pathname, u.searchParams.get("sslmode")]).toEqual(["user1", "secret", "5432", "/postgres", "require"]);
    expect(pooledUrl("postgres://u:p@db.example.com/db")).toBe("postgres://u:p@db.example.com/db");
    expect(pooledUrl("file:./dev.db")).toBe("file:./dev.db");
    const h = new URL(hardenUrl(u.toString(), { connectionLimit: 5 }));
    expect(h.searchParams.get("pgbouncer")).toBe("true");
    expect(h.searchParams.get("connection_limit")).toBe("5");
    expect(new URL(hardenUrl("postgres://u:p@db.example.com/db?connection_limit=9", { connectionLimit: 2 })).searchParams.get("connection_limit")).toBe("9");
  });

  it("retries when the database is out of connection slots", () => {
    expect(isTransientDbError(new Error("too many connections for role \"prisma_migration\""), false)).toBe(true);
    expect(isTransientDbError(new Error("remaining connection slots are reserved for roles with the SUPERUSER attribute"), false)).toBe(true);
  });

  it("adds timeouts and pgbouncer=true to a pooled Postgres URL, keeping what it sets", () => {
    const u = new URL(hardenUrl("postgresql://u:p@ep-x-pooler.aws.neon.tech/db?sslmode=require&connect_timeout=30"));
    expect(u.searchParams.get("sslmode")).toBe("require");
    expect(u.searchParams.get("connect_timeout")).toBe("30");
    expect(u.searchParams.get("pool_timeout")).toBe("10");
    expect(u.searchParams.get("socket_timeout")).toBe("30");
    expect(u.searchParams.get("pgbouncer")).toBe("true");
    expect(new URL(hardenUrl("postgres://u:p@db.example.com/db")).searchParams.has("pgbouncer")).toBe(false);
    expect(hardenUrl("file:./dev.db")).toBe("file:./dev.db");
  });

  it("retries 'never ran' errors for everything and dropped connections for reads only", () => {
    const known = (code: string, message = "x") => new Prisma.PrismaClientKnownRequestError(message, { code, clientVersion: "test" });
    expect(isTransientDbError(known("P1001"), false)).toBe(true);
    expect(isTransientDbError(known("P2024"), false)).toBe(true);
    expect(isTransientDbError(known("P2028", "Transaction API error: Unable to start a transaction in the given time."), false)).toBe(true);
    expect(isTransientDbError(known("P1017"), false)).toBe(false);
    expect(isTransientDbError(known("P1017"), true)).toBe(true);
    expect(isTransientDbError(new Error('prepared statement "s0" already exists'), true)).toBe(true);
    expect(isTransientDbError(new Error('prepared statement "s0" already exists'), false)).toBe(false);
    expect(isTransientDbError(known("P2002"), true)).toBe(false);
    expect(isTransientDbError(known("P2025"), true)).toBe(false);
  });
});
