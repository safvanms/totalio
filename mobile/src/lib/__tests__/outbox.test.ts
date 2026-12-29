let mockOnline = false;
jest.mock("../query-client", () => ({ isOnline: () => mockOnline }));

import { enqueue, enqueueExpenseDelete, flushOutbox, newLocalId, resetOutbox, sendOrQueue, useOutbox } from "../outbox";
import { api, ApiRequestError, SESSION_CHANGED, setApiToken } from "../api";
import { kv, KEYS } from "../storage";
import { useAuth, type CurrentUser } from "~/stores/auth-store";

const person = (id: string): CurrentUser => ({ id, email: `${id}@example.com`, name: id, viaAdmin: false, isDemo: false });

const respond = (status: number, body: unknown = {}) =>
  Promise.resolve({ ok: status >= 200 && status < 300, status, text: () => Promise.resolve(JSON.stringify(body)) } as Response);

describe("offline outbox", () => {
  const fetchMock = jest.fn();
  beforeEach(() => {
    mockOnline = false;
    fetchMock.mockReset();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    useOutbox.setState({ items: [], failures: [], syncing: false });
    kv.remove(KEYS.outbox);
    setApiToken("token-a");
    useAuth.setState({ user: person("user-a"), status: "signedIn" });
  });

  it("queues a write while offline and returns the optimistic stand-in", async () => {
    const r = await sendOrQueue({ method: "POST", path: "/api/expenses", json: { amount: 5 }, label: "Add" }, () => "local");
    expect(r).toBe("local");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(useOutbox.getState().items).toHaveLength(1);
    expect(kv.getJSON(KEYS.outbox, [])).toHaveLength(1); // survives an app restart
  });

  it("sends straight away when mockOnline", async () => {
    mockOnline = true;
    fetchMock.mockReturnValue(respond(200, { id: "e1" }));
    const r = await sendOrQueue({ method: "POST", path: "/api/expenses", json: {}, label: "Add" }, () => null);
    expect(r).toEqual({ id: "e1" });
    expect(useOutbox.getState().items).toHaveLength(0);
  });

  it("edits and deletes of a not-yet-sent row change the queued create instead", async () => {
    const id = newLocalId();
    enqueue({ method: "POST", path: "/api/expenses", json: { amount: 5, note: "a" }, label: "Add", localId: id });
    mockOnline = true; // even mockOnline, a local id can't go to the server
    await sendOrQueue({ method: "PATCH", path: `/api/expenses/${id}`, json: { note: "b" }, label: "Edit" }, () => null);
    expect(useOutbox.getState().items).toHaveLength(1);
    expect(useOutbox.getState().items[0].json).toEqual({ amount: 5, note: "b" });
    enqueueExpenseDelete([id]);
    expect(useOutbox.getState().items).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("flushes in order, keeps retryable failures and drops refused ones", async () => {
    enqueue({ method: "POST", path: "/api/a", label: "A" });
    enqueue({ method: "POST", path: "/api/b", label: "B" });
    enqueue({ method: "POST", path: "/api/c", label: "C" });
    fetchMock
      .mockReturnValueOnce(respond(200))
      .mockReturnValueOnce(respond(400, { error: "Date too old" }))
      .mockReturnValue(respond(503));
    const sent = await flushOutbox();
    expect(sent).toBe(1);
    // A 503 is tried 4 times (lib/api), always with the queued item's own key.
    expect(fetchMock.mock.calls.map((c) => new URL(c[0]).pathname)).toEqual(["/api/a", "/api/b", "/api/c", "/api/c", "/api/c", "/api/c"]);
    const cKeys = fetchMock.mock.calls.slice(2).map((c) => c[1].headers["Idempotency-Key"]);
    expect(new Set(cKeys).size).toBe(1);
    const { items, failures } = useOutbox.getState();
    expect(items.map((i) => i.path)).toEqual(["/api/c"]);
    expect(items[0].attempts).toBe(1);
    expect(failures).toEqual([expect.objectContaining({ label: "B", error: "Date too old" })]);
    expect(items[0].id).toBe(cKeys[0]);
  }, 20_000);

  it("retries a dropped connection with the same key, and queues the save if it never gets through", async () => {
    mockOnline = true;
    fetchMock.mockRejectedValueOnce(new TypeError("Network request failed")).mockReturnValueOnce(respond(201, { id: "e1" }));
    expect(await sendOrQueue({ method: "POST", path: "/api/expenses", json: {}, label: "Add" }, () => null)).toEqual({ id: "e1" });
    const [k1, k2] = fetchMock.mock.calls.map((c) => c[1].headers["Idempotency-Key"]);
    expect(k1).toBeTruthy();
    expect(k2).toBe(k1);

    fetchMock.mockReset();
    fetchMock.mockRejectedValue(new TypeError("Network request failed"));
    const r = await sendOrQueue({ method: "POST", path: "/api/expenses", json: { amount: 5 }, label: "Add" }, () => "local");
    expect(r).toBe("local");
    expect(fetchMock).toHaveBeenCalledTimes(4);
    const items = useOutbox.getState().items;
    expect(items).toHaveLength(1);
    expect(items[0].id).toBe(fetchMock.mock.calls[0][1].headers["Idempotency-Key"]); // re-sent later under the same key
  }, 20_000);

  it("stops on 401 and keeps the queue (the same account signing back in sends it)", async () => {
    enqueue({ method: "POST", path: "/api/a", label: "A" });
    fetchMock.mockReturnValue(respond(401));
    await flushOutbox();
    expect(useOutbox.getState().items).toHaveLength(1);
    expect(useOutbox.getState().failures).toHaveLength(0);
  });

  it("never sends a save in another account than the one it was made in", async () => {
    enqueue({ method: "POST", path: "/api/a", label: "A" }); // saved by user-a
    expect(useOutbox.getState().items[0].owner).toBe("user-a");
    useAuth.setState({ user: person("user-b") });
    fetchMock.mockReturnValue(respond(200));
    await flushOutbox();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(useOutbox.getState().items).toHaveLength(0);
  });

  it("stops when the account changes mid-way, and a reset empties the queue", async () => {
    enqueue({ method: "POST", path: "/api/a", label: "A" });
    enqueue({ method: "POST", path: "/api/b", label: "B" });
    fetchMock.mockImplementation(() => {
      setApiToken("token-b"); // another account signs in while /api/a is on its way
      return respond(200);
    });
    await flushOutbox();
    expect(fetchMock).toHaveBeenCalledTimes(1); // /api/b is never sent with the new account's token
    expect(useOutbox.getState().failures).toHaveLength(0);
    resetOutbox();
    expect(useOutbox.getState().items).toHaveLength(0);
    expect(kv.getJSON(KEYS.outbox, [])).toHaveLength(0);
  });

  it("drops an answer that arrives after the account changed", async () => {
    fetchMock.mockImplementation(() => {
      setApiToken("token-b");
      return respond(200, { secret: "user-a's data" });
    });
    const call = api("/api/vault");
    await expect(call).rejects.toBeInstanceOf(ApiRequestError);
    await expect(call).rejects.toMatchObject({ status: SESSION_CHANGED });
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe("Bearer token-a");
  });

  it("an empty flush doesn't block the next one", async () => {
    await flushOutbox(); // nothing queued
    enqueue({ method: "POST", path: "/api/a", label: "A" });
    fetchMock.mockReturnValue(respond(200));
    expect(await flushOutbox()).toBe(1);
  });

  it("bulk delete sends only server ids", () => {
    const local = newLocalId();
    enqueue({ method: "POST", path: "/api/expenses", label: "Add", localId: local });
    enqueueExpenseDelete([local, "srv1", "srv2"]);
    const items = useOutbox.getState().items;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ method: "DELETE", path: "/api/expenses", json: { ids: ["srv1", "srv2"] } });
  });
});
