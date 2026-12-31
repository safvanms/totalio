let mockOnline = false;
let mockBilling: unknown = { billing: { state: "paid" } };
jest.mock("../query-client", () => ({ isOnline: () => mockOnline, queryClient: { getQueryData: () => mockBilling } }));

import { enqueue, flushOutbox, newLocalId, sendOrQueue, useOutbox } from "../outbox";
import { setApiToken } from "../api";
import { kv, KEYS } from "../storage";
import { useAuth, type CurrentUser } from "~/stores/auth-store";

const person = (id: string): CurrentUser => ({ id, email: `${id}@example.com`, name: id, viaAdmin: false, isDemo: false });
const respond = (status: number, body: unknown = {}) =>
  Promise.resolve({ ok: status >= 200 && status < 300, status, text: () => Promise.resolve(JSON.stringify(body)) } as Response);

const add = (particular: string) =>
  enqueue({ method: "POST", path: "/api/expenses", json: { particular, amount: 10 }, label: `Add "${particular}"`, localId: newLocalId() });

describe("outbox: queued adds go together", () => {
  const fetchMock = jest.fn();
  const calls = () =>
    fetchMock.mock.calls.map((c) => ({
      method: c[1].method as string,
      path: new URL(c[0]).pathname,
      body: c[1].body ? JSON.parse(c[1].body) : undefined,
      key: c[1].headers["Idempotency-Key"] as string,
    }));

  beforeEach(() => {
    mockOnline = false;
    mockBilling = { billing: { state: "paid" } };
    fetchMock.mockReset();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    useOutbox.setState({ items: [], failures: [], syncing: false });
    kv.remove(KEYS.outbox);
    setApiToken("token-a");
    useAuth.setState({ user: person("user-a"), status: "signedIn" });
  });

  it("sends 3 queued adds as one request, in order", async () => {
    add("A");
    add("B");
    add("C");
    fetchMock.mockReturnValue(respond(201, []));
    expect(await flushOutbox()).toBe(3);
    const c = calls();
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ method: "POST", path: "/api/expenses" });
    expect(c[0].body.expenses.map((e: { particular: string }) => e.particular)).toEqual(["A", "B", "C"]);
    expect(c[0].key).toBeTruthy();
    expect(useOutbox.getState().items).toHaveLength(0);
  });

  it("keeps edits and deletes in their place: adds before and after them aren't merged across", async () => {
    add("A");
    add("B");
    enqueue({ method: "PATCH", path: "/api/expenses/e1", json: { amount: 3 }, label: "Edit" });
    add("C");
    enqueue({ method: "DELETE", path: "/api/expenses", json: { ids: ["e2"] }, label: "Delete" });
    add("D");
    add("E");
    fetchMock.mockReturnValue(respond(200, {}));
    expect(await flushOutbox()).toBe(7);
    expect(calls().map((c) => `${c.method} ${c.path} ${c.body?.expenses ? c.body.expenses.length : c.body?.particular ?? ""}`)).toEqual([
      "POST /api/expenses 2",
      "PATCH /api/expenses/e1 ",
      "POST /api/expenses C", // alone: sent exactly as before
      "DELETE /api/expenses ",
      "POST /api/expenses 2",
    ]);
    // A single add still uses its own key.
    const single = calls()[2];
    expect(single.key).toBeTruthy();
  });

  it("resends exactly the same group with the same key until it gets through, even if more were added meanwhile", async () => {
    add("A");
    add("B");
    fetchMock.mockReturnValue(respond(503));
    expect(await flushOutbox()).toBe(0);
    const first = calls();
    expect(new Set(first.map((c) => c.key)).size).toBe(1); // lib/api's own retries: same key
    expect(useOutbox.getState().items).toHaveLength(2);
    add("C"); // queued after the first try
    fetchMock.mockReset();
    fetchMock.mockReturnValue(respond(201, []));
    expect(await flushOutbox()).toBe(3);
    const again = calls();
    expect(again).toHaveLength(2);
    expect(again[0].key).toBe(first[0].key);
    expect(again[0].body.expenses.map((e: { particular: string }) => e.particular)).toEqual(["A", "B"]);
    expect(again[1].body).toMatchObject({ particular: "C" });
    expect(again[1].key).not.toBe(first[0].key);
  }, 20_000);

  it("waits (keeps the group) when the server says the first try is still being saved", async () => {
    add("A");
    add("B");
    fetchMock.mockReturnValue(respond(409, { error: "Your last change is still being saved." }));
    expect(await flushOutbox()).toBe(0);
    expect(useOutbox.getState().items).toHaveLength(2);
    expect(useOutbox.getState().failures).toHaveLength(0);
  });

  it("when the group is refused, sends each on its own so only the wrong one is dropped", async () => {
    add("A");
    add("Bad");
    add("C");
    fetchMock.mockImplementation((_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      if (body.expenses) return respond(400, { error: "The expense date can't be in the future." });
      return body.particular === "Bad" ? respond(400, { error: "The expense date can't be in the future." }) : respond(201, [{ id: "x" }]);
    });
    expect(await flushOutbox()).toBe(2);
    const c = calls();
    expect(c.map((x) => (x.body.expenses ? "group" : x.body.particular))).toEqual(["group", "A", "Bad", "C"]);
    // Each single uses a key of its own, not the group's.
    expect(new Set(c.map((x) => x.key)).size).toBe(4);
    expect(useOutbox.getState().items).toHaveLength(0);
    expect(useOutbox.getState().failures).toEqual([expect.objectContaining({ label: 'Add "Bad"' })]);
  });

  it("never groups a save that was already tried on its own (it may have arrived under its own key)", async () => {
    mockOnline = true;
    fetchMock.mockReturnValue(respond(503));
    await sendOrQueue({ method: "POST", path: "/api/expenses", json: { particular: "Tried", amount: 1 }, label: "Add" }, () => null);
    const triedKey = calls()[0].key;
    add("B");
    fetchMock.mockReset();
    fetchMock.mockReturnValue(respond(201, []));
    expect(await flushOutbox()).toBe(2);
    const c = calls();
    expect(c).toHaveLength(2);
    expect(c[0]).toMatchObject({ key: triedKey, body: { particular: "Tried" } });
    expect(c[1].body).toMatchObject({ particular: "B" });
  }, 20_000);

  it("free plan: groups only when enough free entries are left; unknown plan: one at a time", async () => {
    mockBilling = { billing: { state: "free", freeEntriesLeft: 2 } };
    add("A");
    add("B");
    add("C");
    fetchMock.mockReturnValue(respond(201, []));
    await flushOutbox();
    expect(calls().map((c) => (c.body.expenses ? c.body.expenses.length : 1))).toEqual([1, 1, 1]);

    fetchMock.mockReset();
    fetchMock.mockReturnValue(respond(201, []));
    mockBilling = { billing: { state: "free", freeEntriesLeft: 5 } };
    add("D");
    add("E");
    await flushOutbox();
    expect(calls()).toHaveLength(1);

    fetchMock.mockReset();
    fetchMock.mockReturnValue(respond(201, []));
    mockBilling = undefined;
    add("F");
    add("G");
    await flushOutbox();
    expect(calls()).toHaveLength(2);
  });

  it("an edit of a not-yet-sent add still changes it before it goes out in the group", async () => {
    const id = newLocalId();
    enqueue({ method: "POST", path: "/api/expenses", json: { particular: "A", amount: 1 }, label: "Add", localId: id });
    add("B");
    mockOnline = true;
    await sendOrQueue({ method: "PATCH", path: `/api/expenses/${id}`, json: { amount: 9 }, label: "Edit" }, () => null);
    fetchMock.mockReturnValue(respond(201, []));
    await flushOutbox();
    expect(calls()[0].body.expenses[0]).toEqual({ particular: "A", amount: 9 });
  });
});

describe("outbox: saves queued while one is being sent", () => {
  it("are kept (not wiped when the sent one is removed)", async () => {
    const fetchMock = jest.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    useOutbox.setState({ items: [], failures: [], syncing: false });
    setApiToken("token-a");
    useAuth.setState({ user: person("user-a"), status: "signedIn" });
    enqueue({ method: "PATCH", path: "/api/expenses/e1", json: { amount: 1 }, label: "Edit 1" });
    fetchMock.mockImplementationOnce(() => {
      enqueue({ method: "PATCH", path: "/api/expenses/e2", json: { amount: 2 }, label: "Edit 2" }); // arrives mid-request
      return respond(200, {});
    });
    fetchMock.mockReturnValue(respond(200, {}));
    expect(await flushOutbox()).toBe(2);
    expect(fetchMock.mock.calls.map((c) => new URL(c[0]).pathname)).toEqual(["/api/expenses/e1", "/api/expenses/e2"]);
  });
});

describe("outbox: after the app update", () => {
  it("adds queued by the older app (no 'fresh' mark) are still sent one at a time with their own keys", async () => {
    const fetchMock = jest.fn().mockReturnValue(respond(201, []));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    mockBilling = { billing: { state: "paid" } };
    setApiToken("token-a");
    useAuth.setState({ user: person("user-a"), status: "signedIn" });
    const old = (id: string) => ({ id, method: "POST" as const, path: "/api/expenses", json: { particular: id, amount: 1 }, label: id, createdAt: "2026-12-01T00:00:00Z", attempts: 0, owner: "user-a" });
    useOutbox.setState({ items: [old("k1"), old("k2")], failures: [], syncing: false });
    expect(await flushOutbox()).toBe(2);
    expect(fetchMock.mock.calls.map((c) => c[1].headers["Idempotency-Key"])).toEqual(["k1", "k2"]);
  });
});
