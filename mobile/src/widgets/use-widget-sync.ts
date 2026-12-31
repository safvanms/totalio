import * as React from "react";
import { AppState } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { keys, useCash, useSavings } from "~/hooks/use-data";
import { useFormat } from "~/hooks/use-settings";
import { useCashPosition } from "~/features/dashboard/cash-card";
import { useBudgetOverview } from "~/features/budgets/budget-ui";
import { monthOf } from "@/lib/budget";
import { todayKey } from "@/lib/dates";
import { savingsSummary } from "@/lib/savings";
import { balanceCard, savingsCard } from "./cards";
import { sendBudgetWidget } from "./from-data";
import { getWidgetPrefs, showOnWidget } from "./index";

/** Re-render when the app comes back (a new day changes "today"), or when Settings → Widgets changes. */
const listeners = new Set<() => void>();
export const widgetPrefsChanged = () => listeners.forEach((l) => l());

/**
 * Keeps the home-screen widgets in step with the dashboard while the app is open: the same
 * numbers (cash position, savings, budget overview), sent only when they change.
 * Render once inside the signed-in app, past the lock and unlock screens (the data must be readable).
 * The dashboard already loads the cash, budgets and spending it uses. Savings are read from what's
 * saved on the phone (no extra request each time the app opens): the background refresh and the
 * Savings screen keep them current, and the total itself comes from the money rows.
 */
export function WidgetSync() {
  useWidgetSync(true);
  return null;
}

function useWidgetSync(enabled: boolean) {
  const [tick, setTick] = React.useState(0);
  React.useEffect(() => {
    const bump = () => setTick((n) => n + 1);
    listeners.add(bump);
    const sub = AppState.addEventListener("change", (s) => s === "active" && bump());
    return () => {
      listeners.delete(bump);
      sub.remove();
    };
  }, []);

  const today = todayKey();
  const { money } = useFormat();
  const cash = useCashPosition();
  // Loaded once when this phone has none saved yet; after that only read (no reload on every app open).
  const qc = useQueryClient();
  const savings = useSavings({ enabled: enabled && !qc.getQueryData(keys.savings) });
  const cashRows = useCash();
  const { overview } = useBudgetOverview(monthOf(today));

  React.useEffect(() => {
    if (!enabled || cash.loading) return;
    const { hideAmounts } = getWidgetPrefs();
    showOnWidget("balance", balanceCard(cash.position, money, hideAmounts));
  }, [enabled, cash.loading, cash.position, money, tick]);

  React.useEffect(() => {
    if (!enabled || !savings.data || !cashRows.data) return;
    const { hideAmounts } = getWidgetPrefs();
    const summary = savingsSummary(savings.data, cashRows.data, today);
    showOnWidget("savings", savingsCard(summary, savings.data.length, money, hideAmounts));
  }, [enabled, savings.data, cashRows.data, today, money, tick]);

  React.useEffect(() => {
    if (!enabled || !overview) return;
    // iOS also gets the "a day" figure for each coming midnight, so it stays right on days the app isn't opened.
    sendBudgetWidget(overview, money, getWidgetPrefs().hideAmounts);
  }, [enabled, overview, money, tick]);
}
