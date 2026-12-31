import { create } from "zustand";
import * as Crypto from "expo-crypto";
import { api, ApiRequestError, getApiSession, notDelivered, SESSION_CHANGED } from "./api";
import { useAuth } from "~/stores/auth-store";
import { EMERGENCY_STATUS } from "@/lib/notices";
import { emit } from "./events";
import { isOnline, queryClient } from "./query-client";
import { kv, KEYS } from "./storage";

/*
 * Offline writes. When the phone is offline, adding/editing/deleting expenses,
 * money, borrow/lend entries and budgets is saved here and sent in order once
 * it's back online (on reconnect, on app start, and by the background task).
 *
 * A write is only queued when the device is known to be offline *before*
 * sending, so a request that may have reached the server is never sent twice.
 * New rows get a temporary "local_…" id; editing or deleting such a row before
 * it's sent changes or drops the queued create instead of calling the server.
 *
 * Queued "add one expense" items next to each other go to the server together, as one
 * POST /api/expenses {expenses: [...]} (fewer requests, same result). A group gets its own
 * save-once key the first time it's sent and is resent exactly as it was until it gets through.
 * If the server refuses the group, nothing in it was saved, and its items are sent one at a time
 * as before (so only the one that's wrong is dropped).
 */

export interface OutboxItem {
  id: string;
  method: "POST" | "PATCH" | "PUT" | "DELETE";
  path: string;
  json?: unknown;
  /** Shown in the "waiting to sync" list, e.g. 'Add "Lunch"' */
  label: string;
  /** The temporary id this create stands for */
  localId?: string;
  createdAt: string;
  attempts: number;
  /** The account it was saved in: it's only ever sent while that account is signed in */
  owner?: string;
  /**
   * Never sent in any form (queued before trying). Only these may be put in a group: a save already
   * tried under `id` may have reached the server. Items queued by older app versions don't have it.
   */
  fresh?: boolean;
  /** The save-once key of the group it was sent in: resent with exactly that group */
  batch?: string;
  /** Its group was refused: send it on its own */
  solo?: boolean;
}

export interface OutboxFailure {
  label: string;
  error: string;
  at: string;
}

interface OutboxState {
  items: OutboxItem[];
  failures: OutboxFailure[];
  syncing: boolean;
  clearFailures: () => void;
}

export const useOutbox = create<OutboxState>()(() => ({
  items: kv.getJSON<OutboxItem[]>(KEYS.outbox, []),
  failures: [],
  syncing: false,
  clearFailures: () => useOutbox.setState({ failures: [] }),
}));

const save = (items: OutboxItem[]) => {
  kv.setJSON(KEYS.outbox, items);
  useOutbox.setState({ items });
};

export const isLocalId = (id: string | null | undefined) => !!id && id.startsWith("local_");
export const newLocalId = () => `local_${Crypto.randomUUID().replace(/-/g, "")}`;

/** `id` doubles as the Idempotency-Key the item is sent with: pass the key of a save that was already tried. */
export function enqueue(item: Omit<OutboxItem, "id" | "createdAt" | "attempts">, given?: string) {
  const id = given ?? Crypto.randomUUID();
  const items = useOutbox.getState().items;
  // Edits/deletes of a row that isn't on the server yet act on its queued create.
  const target = item.path.match(/\/(local_[a-z0-9]+)$/)?.[1];
  if (target) {
    const create = items.find((i) => i.localId === target);
    if (create) {
      if (item.method === "DELETE") return save(items.filter((i) => i !== create));
      return save(items.map((i) => (i === create ? { ...i, json: { ...(i.json as object), ...(item.json as object) } } : i)));
    }
  }
  save([...items, { ...item, id, createdAt: new Date().toISOString(), attempts: 0, owner: useAuth.getState().user?.id, ...(given ? {} : { fresh: true }) }]);
}

/** At most this many adds in one request (the server takes up to 200). */
const BATCH_MAX = 50;

/** A queued add of one expense that hasn't been sent in any form yet. */
const groupable = (i: OutboxItem, owner: string | undefined) =>
  i.method === "POST" &&
  i.path === "/api/expenses" &&
  !!i.json &&
  typeof i.json === "object" &&
  !("expenses" in i.json) &&
  i.fresh === true &&
  !i.solo &&
  !i.batch &&
  i.attempts === 0 &&
  i.owner === owner;

/**
 * Whether n adds may go as one request without changing what's saved: one at a time, the free
 * plan could run out partway (then the rest are refused), so on the free plan only when at
 * least n free entries are left. `already`: saves sent earlier in this run, not yet in the saved plan.
 */
function groupAllowed(n: number, already: number) {
  const plan = queryClient.getQueryData<{ billing?: { state?: string; freeEntriesLeft?: number } }>(["billing"])?.billing;
  if (!plan) return false;
  if (plan.state === "paid" || plan.state === "off") return true;
  return plan.state === "free" && (plan.freeEntriesLeft ?? 0) >= n + already;
}

/** The items at the front of the queue that go in one request: a group already started, or a new one (2+). */
function frontGroup(items: OutboxItem[], already: number): OutboxItem[] | null {
  const [first] = items;
  if (!first) return null;
  if (first.batch) {
    let n = 0;
    while (n < items.length && items[n].batch === first.batch) n++;
    return items.slice(0, n);
  }
  if (!groupable(first, first.owner)) return null;
  let n = 0;
  while (n < items.length && n < BATCH_MAX && groupable(items[n], first.owner)) n++;
  if (n < 2 || !groupAllowed(n, already)) return null;
  const key = Crypto.randomUUID();
  const group = items.slice(0, n).map((i) => ({ ...i, batch: key }));
  save([...group, ...items.slice(n)]); // remembered before sending: a retry resends this exact group with this key
  return group;
}

/** Bulk delete of expenses: local ids are dropped from the queue, the rest are sent. */
export function enqueueExpenseDelete(ids: string[]) {
  const local = ids.filter(isLocalId);
  const remote = ids.filter((id) => !isLocalId(id));
  if (local.length) save(useOutbox.getState().items.filter((i) => !i.localId || !local.includes(i.localId)));
  if (remote.length) enqueue({ method: "DELETE", path: "/api/expenses", json: { ids: remote }, label: `Delete ${remote.length} expense${remote.length === 1 ? "" : "s"}` });
}

/**
 * Runs a write now when online; when offline, queues it and returns `offline()`
 * (an optimistic stand-in so the screen updates at once).
 */
export async function sendOrQueue<T>(
  req: { method: OutboxItem["method"]; path: string; json?: unknown; label: string; localId?: string },
  offline: () => T,
): Promise<T> {
  queuedAfterFailure = null;
  const target = req.path.match(/\/(local_[a-z0-9]+)$/)?.[1];
  if (!isOnline() || target) {
    enqueue(req);
    return offline();
  }
  // Online: send now (lib/api retries a dropped connection). If it still can't get through (no
  // connection, or the server is busy or down), keep it in the queue under the same key, so a
  // try that did arrive is never applied twice.
  const key = Crypto.randomUUID();
  try {
    return await api<T>(req.path, { method: req.method, json: req.json, idempotencyKey: key });
  } catch (e) {
    if (!notDelivered(e)) throw e;
    enqueue(req, key);
    queuedAfterFailure = isOnline() ? "server" : "offline";
    setTimeout(() => void flushOutbox(), 5_000); // the connection usually comes back within seconds
    return offline();
  }
}

/** Why the last sendOrQueue saved to the queue instead of sending (read once by offlineNote). */
let queuedAfterFailure: "offline" | "server" | null = null;
export function takeQueuedAfterFailure(): "offline" | "server" | null {
  const v = queuedAfterFailure;
  queuedAfterFailure = null;
  return v;
}

let flushing: Promise<number> | null = null;

/** The queue as it is now, minus this item. */
const without = (item: OutboxItem) => useOutbox.getState().items.filter((i) => i.id !== item.id);

/** Sends what's queued, in order. Stops at the first connection problem. Returns how many were sent. */
export function flushOutbox(): Promise<number> {
  // Cleared in .finally (always a later tick): clearing it inside the run itself happened before the
  // assignment when a run never awaited (an empty queue), leaving it "running" forever, so nothing
  // queued afterwards was ever sent.
  flushing ??= (async () => {
    let sent = 0;
    const mySession = getApiSession();
    useOutbox.setState({ syncing: true });
    try {
      while (useOutbox.getState().items.length) {
        // Signed out or switched accounts meanwhile: stop (the queue belongs to the account it was saved in).
        const me = useAuth.getState().user?.id;
        if (getApiSession() !== mySession || !me) break;
        const [item, ...rest] = useOutbox.getState().items;
        if (item.owner && item.owner !== me) {
          save(rest); // saved in another account: never send it in this one
          continue;
        }
        const group = frontGroup(useOutbox.getState().items, sent);
        if (group) {
          const ids = new Set(group.map((i) => i.id));
          const others = () => useOutbox.getState().items.filter((i) => !ids.has(i.id));
          try {
            await api(item.path, { method: "POST", json: { expenses: group.map((i) => i.json) }, idempotencyKey: group[0].batch });
            sent += group.length;
            save(others());
          } catch (e) {
            const status = e instanceof ApiRequestError ? e.status : -1;
            // Couldn't get through, or (409) the first try is still being saved: resend this exact group later.
            if (status === 0 || status === 408 || status === 409 || status === 429 || status >= 500 || status === -1) {
              save(useOutbox.getState().items.map((i) => (ids.has(i.id) ? { ...i, attempts: i.attempts + 1 } : i)));
              break;
            }
            if (status === 401 || status === SESSION_CHANGED || status === EMERGENCY_STATUS) break; // as below: keep them
            // Refused (nothing in the group was saved): send them one at a time, each with its own key.
            save(useOutbox.getState().items.map((i) => (ids.has(i.id) ? { ...i, batch: undefined, solo: true } : i)));
          }
          continue;
        }
        try {
          await api(item.path, { method: item.method, json: item.json, idempotencyKey: item.id });
          sent++;
          save(without(item)); // not `rest`: anything queued while it was being sent stays
        } catch (e) {
          if (e instanceof ApiRequestError && (e.status === 0 || e.status === 408 || e.status === 429 || e.status >= 500)) {
            save(useOutbox.getState().items.map((i) => (i.id === item.id ? { ...i, attempts: i.attempts + 1 } : i)));
            break; // try again later
          }
          if (e instanceof ApiRequestError && (e.status === 401 || e.status === SESSION_CHANGED)) break; // signed out or switched: stop here
          if (e instanceof ApiRequestError && e.status === EMERGENCY_STATUS) break; // emergency mode: keep it, send it afterwards
          // Refused by the server (e.g. plan ended, date too old): drop it and tell the person.
          save(without(item));
          useOutbox.setState((s) => ({ failures: [...s.failures, { label: item.label, error: e instanceof Error ? e.message : "Failed", at: new Date().toISOString() }] }));
        }
      }
    } finally {
      useOutbox.setState({ syncing: false });
    }
    if (sent) emit("synced");
    return sent;
  })().finally(() => {
    flushing = null;
  });
  return flushing;
}

export const pendingCount = () => useOutbox.getState().items.length;

/** A new session on this phone: nothing queued by the previous account may be sent by the next one. */
export function resetOutbox() {
  kv.remove(KEYS.outbox);
  useOutbox.setState({ items: [], failures: [], syncing: false });
}
