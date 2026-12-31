import { AppState, Platform } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import { focusManager, MutationCache, onlineManager, QueryClient } from "@tanstack/react-query";
import { createSyncStoragePersister } from "@tanstack/query-sync-storage-persister";
import { ApiRequestError } from "./api";
import { APP_VERSION } from "./config";
import { kv, KEYS } from "./storage";
import { useVaultStore } from "@/stores/vault-store";

/*
 * React Query, as on the website, plus what a phone needs:
 *  - online/offline from NetInfo: queries pause offline and resume on reconnect;
 *  - data is shown from the cache and not fetched again on its own: it refreshes when the app
 *    starts (onAppStart), on pull to refresh, after offline saves go through, and when the app
 *    comes back after 30 minutes or more away (lib/sync.ts). A save refreshes what it changed;
 *  - the cache is saved on the device (SQLite kv), so the app opens instantly
 *    and keeps working offline with the last data it saw (persistOptions below).
 */
onlineManager.setEventListener((setOnline) =>
  NetInfo.addEventListener((s) => setOnline(s.isConnected !== false && s.isInternetReachable !== false)),
);

focusManager.setEventListener((handleFocus) => {
  const sub = AppState.addEventListener("change", (state) => {
    if (Platform.OS !== "web") handleFocus(state === "active");
  });
  return () => sub.remove();
});

export const queryClient = new QueryClient({
  // Encrypted accounts: after any save the decrypted copy is out of date (marked only;
  // the lists refetch it). Runs before each mutation's own onSuccess, as on the website.
  mutationCache: new MutationCache({
    onSuccess: () => {
      if (useVaultStore.getState().mode === "encrypted") void queryClient.invalidateQueries({ queryKey: ["vault-data"], refetchType: "none" });
    },
  }),
  defaultOptions: {
    queries: {
      staleTime: Infinity,
      gcTime: 7 * 24 * 3_600_000, // keep for the saved cache
      networkMode: "offlineFirst",
      // lib/api already retries dropped connections and brief outages several times.
      retry: (count, e) => !(e instanceof ApiRequestError && e.status >= 400 && e.status < 500) && count < 1,
    },
    mutations: { networkMode: "always", retry: false },
  },
});

/** Holds nothing private: safe to keep on disk for an encrypted account. */
export const KEEP_WHEN_ENCRYPTED = ["vault-status", "billing", "settings", "mobile-config"];

export const persister = createSyncStoragePersister({
  key: KEYS.queryCache,
  storage: { getItem: kv.get, setItem: kv.set, removeItem: kv.remove },
  throttleTime: 2_000,
});

export const persistOptions = {
  persister,
  maxAge: 7 * 24 * 3_600_000,
  buster: APP_VERSION,
  dehydrateOptions: {
    // Only data that loaded fine, and never one-off lookups. An end-to-end encrypted
    // account's decrypted data stays in memory only: just its (locked) status is kept.
    shouldDehydrateQuery: (q: { state: { status: string }; queryKey: readonly unknown[] }) =>
      q.state.status === "success" &&
      !["auth-methods", "reset-token", "vault-data"].includes(String(q.queryKey[0])) &&
      (useVaultStore.getState().mode !== "encrypted" || KEEP_WHEN_ENCRYPTED.includes(String(q.queryKey[0]))),
  },
};

export const isOnline = () => onlineManager.isOnline();

/** After the saved cache is loaded at app start: show it at once, then fetch everything fresh (the "reload"). */
export function onAppStart() {
  // A fetch already running started after the cache loaded, so it is fresh: let it finish.
  void queryClient.invalidateQueries(undefined, { cancelRefetch: false });
}

/** Mark everything out of date and fetch what is on screen now (pull to refresh, coming back after a while). */
export function refreshEverything() {
  return queryClient.invalidateQueries();
}
