import { api, ApiRequestError, setApiToken } from "../api";
import { on } from "../events";

const respond = (status: number, body: unknown) =>
  Promise.resolve({ ok: status >= 200 && status < 300, status, text: () => Promise.resolve(body === undefined ? "" : JSON.stringify(body)) } as Response);

describe("api client", () => {
  const fetchMock = jest.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    setApiToken(null);
  });

  it("sends the bearer token and the client header, never a cookie", async () => {
    setApiToken("tok123");
    fetchMock.mockReturnValue(respond(200, { ok: true }));
    await api("/api/expenses", { method: "POST", json: { a: 1 } });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/api\/expenses$/);
    expect(init.headers.Authorization).toBe("Bearer tok123");
    expect(init.headers["X-Totalio-Client"]).toMatch(/^mobile\//);
    expect(init.headers["Content-Type"]).toBe("application/json");
    expect(init.body).toBe(JSON.stringify({ a: 1 }));
    expect(init.headers.Cookie).toBeUndefined();
  });

  it("raises the server's message with status and details", async () => {
    fetchMock.mockReturnValue(respond(422, { error: "Wrong password", details: { pdf: "password" } }));
    await expect(api("/api/statements/read")).rejects.toMatchObject({ status: 422, message: "Wrong password", details: { pdf: "password" } });
  });

  it("reports no network as status 0 (so writes can be queued)", async () => {
    fetchMock.mockRejectedValue(new TypeError("Network request failed"));
    const err = (await api("/api/x").catch((e: unknown) => e)) as ApiRequestError;
    expect(err).toBeInstanceOf(ApiRequestError);
    expect(err.status).toBe(0);
  });

  it("emits session-expired on 401 for a signed-in request, but not for sign-in calls", async () => {
    const seen = jest.fn();
    const stop = on("session-expired", seen);
    setApiToken("t");
    fetchMock.mockReturnValue(respond(401, { error: "Sign in" }));
    await api("/api/expenses").catch(() => {});
    await api("/api/auth/login", { method: "POST" }).catch(() => {});
    await api("/api/x", { quiet401: true }).catch(() => {});
    expect(seen).toHaveBeenCalledTimes(1);
    stop();
  });

  it("emits billing on 402", async () => {
    const seen = jest.fn();
    const stop = on("billing", seen);
    fetchMock.mockReturnValue(respond(402, { error: "Plan ended" }));
    await api("/api/expenses").catch(() => {});
    expect(seen).toHaveBeenCalledTimes(1);
    stop();
  });
});
