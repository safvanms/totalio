import { AppState } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import * as BackgroundTask from "expo-background-task";
import * as TaskManager from "expo-task-manager";
import { api, setApiToken, getApiToken } from "./api";
import { flushOutbox, pendingCount } from "./outbox";
import { on } from "./events";
import { queryClient, refreshEverything } from "./query-client";
import { kv, KEYS, secure } from "./storage";
import { rescheduleEmiReminders } from "~/features/emis/emi-notifications";
import { rescheduleMoneyReminders } from "~/features/reminders/money-reminders";
import { updateWidgetsFromCache, widgetRanges } from "~/widgets/from-data";
import type { CurrentUser } from "~/stores/auth-store";
import type { CashEntry } from "@/lib/types";
import { todayKey } from "@/lib/dates";

/*
 * Keeping the phone and the server in step:
 *  - foreground: send queued writes when the connection comes back or the app
 *    is opened, then refresh what's on screen;
 *  - background (expo-background-task, at most every ~15 min, when the OS
 *    allows): send queued writes (nothing is sent when the queue is empty), and
 *    at most every 2 hours refresh the saved data, so the app opens with recent
 *    numbers (opening the app reloads what's on screen anyway).
 */
export const SYNC_TASK = "totalio-background-sync";

/** Queries worth refreshing in the background (cheap, and what the first screens show). */
/** Loans, EMIs and Credit Book feed reminders: refreshed in the background only if this phone uses them (saved here). */
const IF_USED_KEYS = [["loans"], ["emis"], ["parties"]];

/** The saved data is refreshed in the background at most this often (each refresh is about 6–9 requests). */
const REFRESH_EVERY_MS = 2 * 3_600_000;

/** Whether the background refresh is due (also when the clock was changed backwards). */
export function refreshDue(last: number, now = Date.now()) {
  return !last || now - last >= REFRESH_EVERY_MS || now < last;
}

/** False for an end-to-end encrypted account: its data can only be read while unlocked in the app. */
async function readableInBackground(): Promise<boolean> {
  const vault =
    queryClient.getQueryData<{ state?: string }>(["vault-status"]) ??
    (await queryClient.fetchQuery<{ state?: string }>({ queryKey: ["vault-status"], queryFn: () => api("/api/vault") }).catch(() => null));
  return !!vault && vault.state !== "encrypted";
}

/**
 * The background refresh: only what the widgets and reminders read (settings, money, budgets,
 * categories, savings, the 13 months of spending budgets look at, and loans, EMIs and Credit Book
 * when used), not every list the app has saved. Screens fetch the rest when they are opened.
 */
async function refreshForWidgetsAndReminders() {
  const fresh = <T,>(queryKey: readonly unknown[], path: string) => queryClient.fetchQuery<T>({ queryKey, queryFn: () => api<T>(path), staleTime: 0 });
  const today = todayKey();
  const { year } = widgetRanges(undefined, today);
  const [cash] = await Promise.allSettled([
    fresh<CashEntry[]>(["cash"], "/api/cash"),
    fresh(["settings"], "/api/settings"),
    fresh(["budgets"], "/api/budgets"),
    fresh(["categories"], "/api/categories"),
    fresh(["savings"], "/api/savings"),
    fresh(["points", year.from, year.to], `/api/data?from=${year.from}&to=${year.to}`),
    ...IF_USED_KEYS.map((queryKey) => queryClient.refetchQueries({ queryKey, type: "all" })),
  ]);
  // A money period that runs past today needs its own spending list (the year's stops at today).
  const { window } = widgetRanges(cash.status === "fulfilled" ? cash.value : undefined, today);
  if (window && window.to > year.to) await fresh(["points", window.from, window.to], `/api/data?from=${window.from}&to=${window.to}`).catch(() => {});
}

async function syncOnce(): Promise<boolean> {
  if (!getApiToken()) {
    const token = await secure.get(KEYS.token).catch(() => null);
    if (!token) return false;
    setApiToken(token);
  }
  const before = pendingCount();
  const sent = await flushOutbox();
  // Queued writes were sent: everything saved is out of date (screens fetch it when next opened).
  if (before) await queryClient.invalidateQueries({ refetchType: "none" });
  const readable = await readableInBackground();
  // Refresh when it's due, or when queued writes were just sent (the totals changed).
  if (readable && (sent || refreshDue(Number(kv.get(KEYS.backgroundRefreshAt) ?? 0)))) {
    await refreshForWidgetsAndReminders();
    kv.set(KEYS.backgroundRefreshAt, String(Date.now()));
  }
  // The widgets from what's saved (no requests): also moves "days left" and the daily budget on with the date.
  // Never for an "open their account" session from /admin.
  const user = kv.getJSON<CurrentUser | null>(KEYS.user, null);
  if (readable && user && !user.viaAdmin) updateWidgetsFromCache();
  // Keep the EMI & bill, Savings, loan and Credit Book reminders rolling forward even when the app isn't opened.
  await rescheduleEmiReminders();
  await rescheduleMoneyReminders();
  return true;
}

// Must be defined at module scope (imported from the root layout) so the OS can wake it.
TaskManager.defineTask(SYNC_TASK, async () => {
  try {
    await syncOnce();
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

export async function registerBackgroundSync() {
  // Dev builds: a background wake-up starts React before the screen, and the dev launcher then
  // crashes when the app is opened ("App react context shouldn't be created before"). Release builds are fine.
  if (__DEV__) return unregisterBackgroundSync();
  try {
    if ((await BackgroundTask.getStatusAsync()) !== BackgroundTask.BackgroundTaskStatus.Available) return;
    if (!(await TaskManager.isTaskRegisteredAsync(SYNC_TASK))) await BackgroundTask.registerTaskAsync(SYNC_TASK, { minimumInterval: 15 });
  } catch {
    /* not available on this device (e.g. simulator restrictions) */
  }
}

export async function unregisterBackgroundSync() {
  if (await TaskManager.isTaskRegisteredAsync(SYNC_TASK).catch(() => false)) await BackgroundTask.unregisterTaskAsync(SYNC_TASK).catch(() => {});
}

/** Away this long, the app fetches everything again when it comes back (the data is otherwise kept). */
export const AWAY_REFRESH_MS = 30 * 60_000;

/** True when the app was in the background long enough to fetch everything again. */
export function awayLongEnough(leftAt: number, now = Date.now()) {
  return leftAt > 0 && (now - leftAt >= AWAY_REFRESH_MS || now < leftAt);
}

/** Foreground triggers; returns a cleanup. Call once while signed in. */
export function startForegroundSync(): () => void {
  let wasOffline = false;
  let leftAt = 0;
  const net = NetInfo.addEventListener((s) => {
    const online = s.isConnected !== false && s.isInternetReachable !== false;
    // flushOutbox emits "synced" when it sent anything, which reloads (below): no second reload here.
    if (online && wasOffline) void flushOutbox();
    wasOffline = !online;
  });
  const app = AppState.addEventListener("change", (st) => {
    if (st === "background") {
      leftAt = Date.now();
      return;
    }
    if (st !== "active") return;
    const stale = awayLongEnough(leftAt);
    leftAt = 0;
    // Saves waiting to go out first; "synced" then fetches everything (below).
    if (pendingCount()) void flushOutbox();
    else if (stale) void refreshEverything();
  });
  const synced = on("synced", () => void queryClient.invalidateQueries());
  if (pendingCount()) void flushOutbox();
  return () => {
    net();
    app.remove();
    synced();
  };
}
