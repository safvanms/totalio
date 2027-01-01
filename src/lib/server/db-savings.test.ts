import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { coalesce } from "./coalesce";
import { countQuery, routeLabel, usageDays, withUsageLabel } from "./db-usage";

vi.mock("./db", () => ({ prisma: { siteSetting: { findMany: async () => [] } } }));

const deferred = <T,>() => {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

describe("coalesce: requests asking together share one lookup", () => {
  it("runs once for callers that ask while it runs, and again afterwards", async () => {
    const d = deferred<number>();
    const fn = vi.fn(() => d.promise);
    const get = coalesce((k: string) => k, fn);
    const a = get("u1");
    const b = get("u1");
    expect(fn).toHaveBeenCalledTimes(1);
    d.resolve(7);
    expect(await Promise.all([a, b])).toEqual([7, 7]);
    // Nothing is kept: the next request reads again.
    fn.mockImplementation(() => Promise.resolve(8));
    expect(await get("u1")).toBe(8);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("keeps different keys apart", async () => {
    const fn = vi.fn(async (k: string) => k.toUpperCase());
    const get = coalesce((k: string) => k, fn);
    expect(await Promise.all([get("a"), get("b")])).toEqual(["A", "B"]);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("a failure reaches only the callers that waited, and isn't kept", async () => {
    const d = deferred<number>();
    const get = coalesce((k: string) => k, vi.fn().mockReturnValueOnce(d.promise).mockResolvedValueOnce(5));
    const a = get("x");
    d.reject(new Error("db down"));
    await expect(a).rejects.toThrow("db down");
    expect(await get("x")).toBe(5);
  });

  it("forget(): a lookup from before a change isn't handed to later callers", async () => {
    const old = deferred<string>();
    const fn = vi.fn().mockReturnValueOnce(old.promise).mockResolvedValueOnce("new");
    const get = coalesce((k: string) => k, fn);
    const before = get("s");
    get.forget("s"); // e.g. signed out
    const after = get("s");
    old.resolve("old");
    expect(await before).toBe("old");
    expect(await after).toBe("new");
    // The old lookup finishing doesn't remove the newer one's entry.
    expect(fn).toHaveBeenCalledTimes(2);
  });
});

describe("database-use counter", () => {
  it("names a request by method and path, ids folded", () => {
    expect(routeLabel(new Request("https://x.test/api/expenses/clx1234567890abcdefghijk?x=1", { method: "PATCH" }))).toBe("PATCH /api/expenses/:id");
    expect(routeLabel(new Request("https://x.test/api/cash"))).toBe("GET /api/cash");
    expect(routeLabel(new Request("https://x.test/api/parties/123/entries"))).toBe("GET /api/parties/:id/entries");
  });

  it("counts queries under the request that made them, the rest under pages and background", async () => {
    withUsageLabel("GET /api/cash", () => {
      countQuery();
      countQuery();
    });
    countQuery();
    const [today] = await usageDays(1);
    expect(today.byRoute["GET /api/cash"]).toBe(2);
    expect(today.byRoute["Pages and background"]).toBe(1);
    expect(today.total).toBe(3);
  });
});
