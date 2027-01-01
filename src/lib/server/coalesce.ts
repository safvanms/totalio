import "server-only";

/**
 * Requests that need the same answer at the same moment share one database lookup.
 *
 * Opening the app sends several requests together, and each used to look up the same
 * login, plan and encryption status. With this, a lookup already on its way is shared by
 * every request that asks while it runs. Nothing is kept once it finishes: the next request
 * reads the database again, so a logout, payment or change is seen exactly as before.
 * A failed lookup fails only the requests that were waiting for it.
 *
 * Code that changes the data calls forget(key) right after writing, so a lookup that
 * started before the write is never handed to a request that asks after it.
 */
export function coalesce<A extends unknown[], T>(
  keyOf: (...args: A) => string,
  fn: (...args: A) => Promise<T>,
): ((...args: A) => Promise<T>) & { forget: (key: string) => void; forgetAll: () => void } {
  const inFlight = new Map<string, Promise<T>>();
  const run = (...args: A) => {
    const key = keyOf(...args);
    const running = inFlight.get(key);
    if (running) return running;
    const p = fn(...args).finally(() => {
      if (inFlight.get(key) === p) inFlight.delete(key);
    });
    inFlight.set(key, p);
    return p;
  };
  return Object.assign(run, { forget: (key: string) => void inFlight.delete(key), forgetAll: () => inFlight.clear() });
}
