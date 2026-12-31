import { AppState } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import * as BackgroundTask from "expo-background-task";
import * as TaskManager from "expo-task-manager";
import { setApiToken, getApiToken } from "./api";
import { flushOutbox, pendingCount } from "./outbox";
import { on } from "./events";
import { queryClient, refreshEverything } from "./query-client";
import { kv, KEYS, secure } from "./storage";
import { rescheduleEmiReminders } from "~/features/emis/emi-notifications";
import { rescheduleMoneyReminders } from "~/features/reminders/money-reminders";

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
const BACKGROUND_KEYS = [["categories"], ["settings"], ["billing"], ["cash"], ["budgets"], ["loans"], ["points"], ["emis"], ["parties"], ["savings"]];

/** The saved data is refreshed in the background at most this often (each refresh is ~10 requests). */
const REFRESH_EVERY_MS = 2 * 3_600_000;

/** Whether the background refresh is due (also when the clock was changed backwards). */
export function refreshDue(last: number, now = Date.now()) {
  return !last || now - last >= REFRESH_EVERY_MS || now < last;
}

async function syncOnce(): Promise<boolean> {
  if (!getApiToken()) {
    const token = await secure.get(KEYS.token).catch(() => null);
    if (!token) return false;
    setApiToken(token);
  }
  const before = pendingCount();
  const sent = await flushOutbox();
  // Refresh when it's due, or when queued writes were just sent (the totals changed).
  if (sent || refreshDue(Number(kv.get(KEYS.backgroundRefreshAt) ?? 0))) {
    await Promise.all(BACKGROUND_KEYS.map((queryKey) => queryClient.refetchQueries({ queryKey, type: "all" }).catch(() => {})));
    kv.set(KEYS.backgroundRefreshAt, String(Date.now()));
  }
  // Queued writes were sent: everything else is out of date too (the keys above were just reloaded, after the writes).
  if (before) await queryClient.invalidateQueries({ predicate: (q) => !BACKGROUND_KEYS.some(([k]) => q.queryKey[0] === k) });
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
