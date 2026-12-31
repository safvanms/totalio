import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo";
import type { Widget } from "expo-widgets";
import { kv } from "~/lib/storage";
import { signedOutCard, WIDGET_URLS, type WidgetCard } from "./cards";

/*
 * Home-screen widgets (iOS and Android): Total balance, Total savings and Budget.
 * Names match the expo-widgets entries in app.config.ts. The app sends each one ready-made text
 * (cards.ts) whenever the numbers change (use-widget-sync.ts); a widget never calls the server.
 */

export type WidgetKey = "balance" | "savings" | "budget";

/**
 * The widgets, or null on a build without them (an older app binary getting this code as an
 * over-the-air update, or a development build made before widgets were added): then every
 * widget call simply does nothing, instead of crashing the app at launch.
 */
let made: Record<WidgetKey, Widget<WidgetCard>> | null | undefined;
function widgets() {
  if (made !== undefined) return made;
  made = null;
  try {
    if (!requireOptionalNativeModule("ExpoWidgets")) return made;
    // Loaded only now: the package requires its native module as soon as it's imported.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { createWidget } = require("expo-widgets") as typeof import("expo-widgets");
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { cardLayout } = require("./layout") as typeof import("./layout"); // imports @expo/ui (native too)
    made = {
      balance: createWidget<WidgetCard>("TotalioBalance", cardLayout, signedOutCard("Total balance", WIDGET_URLS.balance)),
      savings: createWidget<WidgetCard>("TotalioSavings", cardLayout, signedOutCard("Total savings", WIDGET_URLS.savings)),
      budget: createWidget<WidgetCard>("TotalioBudget", cardLayout, signedOutCard("Budget", WIDGET_URLS.budget)),
    };
  } catch (e) {
    console.warn("[widgets] not available", e);
  }
  return made;
}

const PREFS_KEY = "totalio.widgets";
const SENT_KEY = "totalio.widgets.sent";

/** Settings → Widgets, kept on this phone. */
export interface WidgetPrefs {
  hideAmounts: boolean;
}
export function getWidgetPrefs(): WidgetPrefs {
  return { hideAmounts: false, ...kv.getJSON<Partial<WidgetPrefs>>(PREFS_KEY, {}) };
}
export function setWidgetPrefs(p: Partial<WidgetPrefs>) {
  kv.setJSON(PREFS_KEY, { ...getWidgetPrefs(), ...p });
}

/** What each widget was last sent (so an unchanged widget isn't reloaded: iOS limits reloads). */
const sent = (): Partial<Record<WidgetKey, string>> => kv.getJSON(SENT_KEY, {});

/**
 * Sends a widget its card. `timeline` (iOS only): later entries, e.g. the budget's per-day figure
 * at each coming midnight; Android shows the first card until the app sends a new one.
 */
export function showOnWidget(key: WidgetKey, card: WidgetCard, timeline: { date: Date; card: WidgetCard }[] = []) {
  const w = widgets()?.[key];
  if (!w) return;
  const body = JSON.stringify([card, Platform.OS === "ios" ? timeline.map((t) => [t.date.toISOString().slice(0, 10), t.card]) : []]);
  const last = sent();
  if (last[key] === body) return;
  try {
    if (Platform.OS === "ios" && timeline.length) w.updateTimeline([{ date: new Date(), props: card }, ...timeline.map((t) => ({ date: t.date, props: t.card }))]);
    else w.updateSnapshot(card);
    kv.setJSON(SENT_KEY, { ...last, [key]: body });
  } catch (e) {
    console.warn("[widgets] update failed", e);
  }
}

/** Signed out (or another account): no one's numbers stay on the home screen. */
export function clearWidgets() {
  showOnWidget("balance", signedOutCard("Total balance", WIDGET_URLS.balance));
  showOnWidget("savings", signedOutCard("Total savings", WIDGET_URLS.savings));
  showOnWidget("budget", signedOutCard("Budget", WIDGET_URLS.budget));
}
