/** Tiny app-wide event bus (the website uses window events for the same signals). */
type Handler = () => void;
const handlers = new Map<string, Set<Handler>>();

export type AppEvent = "session-expired" | "billing" | "vault" | "synced" | "emergency" | "server-down" | "server-up";

export function on(event: AppEvent, fn: Handler): () => void {
  let set = handlers.get(event);
  if (!set) handlers.set(event, (set = new Set()));
  set.add(fn);
  return () => set!.delete(fn);
}

export function emit(event: AppEvent) {
  handlers.get(event)?.forEach((fn) => {
    try {
      fn();
    } catch {
      /* a listener's problem isn't the emitter's */
    }
  });
}
