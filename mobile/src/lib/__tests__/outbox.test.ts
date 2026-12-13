let mockOnline = false;
jest.mock("../query-client", () => ({ isOnline: () => mockOnline }));

import { enqueue, enqueueExpenseDelete, flushOutbox, newLocalId, sendOrQueue, useOutbox } from "../outbox";
import { kv, KEYS } from "../storage";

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
      .mockReturnValueOnce(respond(503));
    const sent = await flushOutbox();
    expect(sent).toBe(1);
    expect(fetchMock.mock.calls.map((c) => new URL(c[0]).pathname)).toEqual(["/api/a", "/api/b", "/api/c"]);
    const { items, failures } = useOutbox.getState();
    expect(items.map((i) => i.path)).toEqual(["/api/c"]);
    expect(items[0].attempts).toBe(1);
    expect(failures).toEqual([expect.objectContaining({ label: "B", error: "Date too old" })]);
  });

  it("stops on 401 and keeps the queue for the next sign-in", async () => {
    enqueue({ method: "POST", path: "/api/a", label: "A" });
    fetchMock.mockReturnValue(respond(401));
    await flushOutbox();
    expect(useOutbox.getState().items).toHaveLength(1);
    expect(useOutbox.getState().failures).toHaveLength(0);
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
