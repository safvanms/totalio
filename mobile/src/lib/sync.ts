import { AppState } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import * as BackgroundTask from "expo-background-task";
import * as TaskManager from "expo-task-manager";
import { setApiToken, getApiToken } from "./api";
import { flushOutbox, pendingCount } from "./outbox";
import { on } from "./events";
import { queryClient } from "./query-client";
import { KEYS, secure } from "./storage";
import { rescheduleEmiReminders } from "~/features/emis/emi-notifications";
import { rescheduleMoneyReminders } from "~/features/reminders/money-reminders";

/*
 * Keeping the phone and the server in step:
 *  - foreground: send queued writes when the connection comes back or the app
 *    is opened, then refresh what's on screen;
 *  - background (expo-background-task, at most every ~15 min, when the OS
 *    allows): send queued writes and refresh the saved data, so the app opens
 *    with current numbers.
 */
export const SYNC_TASK = "totalio-background-sync";

/** Queries worth refreshing in the background (cheap, and what the first screens show). */
const BACKGROUND_KEYS = [["categories"], ["settings"], ["billing"], ["cash"], ["budgets"], ["loans"], ["points"], ["emis"], ["parties"], ["savings"]];

async function syncOnce(): Promise<boolean> {
  if (!getApiToken()) {
    const token = await secure.get(KEYS.token).catch(() => null);
    if (!token) return false;
    setApiToken(token);
  }
  const before = pendingCount();
  await flushOutbox();
  await Promise.all(BACKGROUND_KEYS.map((queryKey) => queryClient.refetchQueries({ queryKey, type: "all" }).catch(() => {})));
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

/** Foreground triggers; returns a cleanup. Call once while signed in. */
export function startForegroundSync(): () => void {
  let wasOffline = false;
  const net = NetInfo.addEventListener((s) => {
    const online = s.isConnected !== false && s.isInternetReachable !== false;
    // flushOutbox emits "synced" when it sent anything, which reloads (below): no second reload here.
    if (online && wasOffline) void flushOutbox();
    wasOffline = !online;
  });
  const app = AppState.addEventListener("change", (st) => {
    if (st === "active" && pendingCount()) void flushOutbox();
  });
  const synced = on("synced", () => void queryClient.invalidateQueries());
  if (pendingCount()) void flushOutbox();
  return () => {
    net();
    app.remove();
    synced();
  };
}
