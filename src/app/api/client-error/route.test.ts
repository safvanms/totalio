import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const send = (body: string) => POST(new Request("http://x/api/client-error", { method: "POST", body, headers: { "user-agent": "TestBrowser/1" } }));

describe("/api/client-error", () => {
  afterEach(() => vi.restoreAllMocks());

  it("logs the crash with the path only, never the query", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await send(JSON.stringify({ kind: "page-error", message: "boom", stack: "at x", path: "/verify-email?email=a@b.c" }));
    expect(res.status).toBe(204);
    expect(log).toHaveBeenCalledTimes(1);
    const [tag, json] = log.mock.calls[0] as [string, string];
    expect(tag).toBe("[client-error]");
    const entry = JSON.parse(json);
    expect(entry).toMatchObject({ kind: "page-error", message: "boom", path: "/verify-email", ua: "TestBrowser/1" });
    expect(json).not.toContain("a@b.c");
  });

  it("ignores malformed reports and trims long fields", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await send("not json")).status).toBe(204);
    expect(log).not.toHaveBeenCalled();
    await send(JSON.stringify({ message: "m".repeat(5000) }));
    expect(JSON.parse(log.mock.calls[0][1] as string).message).toHaveLength(500);
  });
});
