import { create } from "zustand";
import { api, ApiRequestError, setApiToken } from "~/lib/api";
import { kv, KEYS, secure } from "~/lib/storage";
import { useWelcome } from "./welcome-store";

/** The signed-in person, as /api/auth/me returns it (SessionUser on the server). */
export interface CurrentUser {
  id: string;
  email: string;
  name: string;
  viaAdmin: boolean;
  isDemo: boolean;
  createdAt?: string;
  emailPending?: boolean;
  demoPromptSeen?: boolean;
}

export type AuthStatus = "loading" | "signedOut" | "verify" | "signedIn";

interface AuthState {
  status: AuthStatus;
  user: CurrentUser | null;
  /** Read the stored session at launch (works offline with the cached profile). */
  bootstrap: () => Promise<void>;
  /** A sign-in endpoint returned a session token. */
  signInWithToken: (token: string) => Promise<CurrentUser | null>;
  /** Re-read the profile (after verifying email, renaming…). */
  refresh: () => Promise<CurrentUser | null>;
  setUser: (u: CurrentUser) => void;
  /** Ends the session here (and on the server unless `local`). */
  signOut: (opts?: { local?: boolean }) => Promise<void>;
  /** "Try the demo": a temporary account; the own token is kept aside. */
  startDemo: () => Promise<void>;
  exitDemo: () => Promise<void>;
}

const statusOf = (u: CurrentUser | null): AuthStatus => (!u ? "signedOut" : u.emailPending && !u.viaAdmin ? "verify" : "signedIn");

/** Hooks registered by other modules (push, query cache) to run around sign-out. */
const signOutHooks: (() => Promise<void> | void)[] = [];
export const onSignOut = (fn: () => Promise<void> | void) => signOutHooks.push(fn);

export const useAuth = create<AuthState>()((set, get) => ({
  status: "loading",
  user: null,

  bootstrap: async () => {
    const token = await secure.get(KEYS.token).catch(() => null);
    if (!token) return set({ status: "signedOut", user: null });
    setApiToken(token);
    const cached = kv.getJSON<CurrentUser | null>(KEYS.user, null);
    // Open the app straight away (the screens show skeletons until their data
    // arrives); the profile is checked in the background and a 401 signs out.
    set(cached ? { user: cached, status: statusOf(cached) } : { status: "signedIn" });
    void get()
      .refresh()
      .catch(() => {}); // offline or the server is down: keep going with what we have
  },

  signInWithToken: async (token) => {
    // The animated logo until the first data is in (components/layout/welcome-loader.tsx).
    useWelcome.getState().arm();
    await secure.set(KEYS.token, token);
    setApiToken(token);
    return get().refresh();
  },

  refresh: async () => {
    try {
      const me = await api<CurrentUser>("/api/auth/me", { quiet401: true });
      kv.setJSON(KEYS.user, me);
      set({ user: me, status: statusOf(me) });
      return me;
    } catch (e) {
      // 403 with { verify: "email" }: signed in, email not confirmed yet.
      if (e instanceof ApiRequestError && e.status === 401) {
        await get().signOut({ local: true });
        return null;
      }
      throw e;
    }
  },

  setUser: (u) => {
    kv.setJSON(KEYS.user, u);
    set({ user: u, status: statusOf(u) });
  },

  signOut: async (opts = {}) => {
    for (const fn of signOutHooks) await Promise.resolve(fn()).catch(() => {});
    if (!opts.local) await api("/api/auth/logout", { method: "POST", quiet401: true }).catch(() => {});
    await secure.remove(KEYS.token).catch(() => {});
    await secure.remove(KEYS.ownToken).catch(() => {});
    setApiToken(null);
    kv.clearExcept([KEYS.prefs, KEYS.pushToken]);
    set({ status: "signedOut", user: null });
  },

  startDemo: async () => {
    const own = await secure.get(KEYS.token);
    const r = await api<{ ok: true; token?: string }>("/api/demo", { method: "POST" });
    if (!r.token) throw new Error("The demo couldn't be started. Please try again.");
    if (own) await secure.set(KEYS.ownToken, own);
    for (const fn of signOutHooks) await Promise.resolve(fn()).catch(() => {});
    kv.clearExcept([KEYS.prefs, KEYS.pushToken]);
    await get().signInWithToken(r.token);
  },

  exitDemo: async () => {
    await api("/api/demo", { method: "DELETE" }).catch(() => {});
    const own = await secure.get(KEYS.ownToken);
    for (const fn of signOutHooks) await Promise.resolve(fn()).catch(() => {});
    await secure.remove(KEYS.ownToken);
    kv.clearExcept([KEYS.prefs, KEYS.pushToken]);
    if (own) {
      await get().signInWithToken(own);
    } else {
      await secure.remove(KEYS.token);
      setApiToken(null);
      set({ status: "signedOut", user: null });
    }
  },
}));

export const useUser = (): CurrentUser => {
  const u = useAuth((s) => s.user);
  if (!u) throw new Error("useUser() used outside the signed-in app");
  return u;
};

export function initials(name: string, email: string) {
  const src = name.trim() || email;
  const parts = src.split(/[\s@._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}
