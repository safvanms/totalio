import { create } from "zustand";
import * as Crypto from "expo-crypto";
import { api, ApiRequestError, getApiSession, notDelivered, SESSION_CHANGED } from "./api";
import { useAuth } from "~/stores/auth-store";
import { EMERGENCY_STATUS } from "@/lib/notices";
import { emit } from "./events";
import { isOnline } from "./query-client";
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
export function enqueue(item: Omit<OutboxItem, "id" | "createdAt" | "attempts">, id: string = Crypto.randomUUID()) {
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
  save([...items, { ...item, id, createdAt: new Date().toISOString(), attempts: 0, owner: useAuth.getState().user?.id }]);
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
        try {
          await api(item.path, { method: item.method, json: item.json, idempotencyKey: item.id });
          sent++;
          save(rest);
        } catch (e) {
          if (e instanceof ApiRequestError && (e.status === 0 || e.status === 408 || e.status === 429 || e.status >= 500)) {
            save([{ ...item, attempts: item.attempts + 1 }, ...rest]);
            break; // try again later
          }
          if (e instanceof ApiRequestError && (e.status === 401 || e.status === SESSION_CHANGED)) break; // signed out or switched: stop here
          if (e instanceof ApiRequestError && e.status === EMERGENCY_STATUS) break; // emergency mode: keep it, send it afterwards
          // Refused by the server (e.g. plan ended, date too old): drop it and tell the person.
          save(rest);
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
