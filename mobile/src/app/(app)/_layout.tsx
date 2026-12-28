import * as React from "react";
import { View } from "react-native";
import { Stack } from "expo-router";
import { useAuth } from "~/stores/auth-store";
import { useLocked, usePlan, useBillingEvents, useVaultStatus } from "~/hooks/use-billing";
import { useMobileConfig, versionBelow } from "~/hooks/use-config";
import { registerForPush, getNotificationPrefs, scheduleDailyReminder } from "~/lib/notifications";
import { registerBackgroundSync, startForegroundSync } from "~/lib/sync";
import { APP_VERSION } from "~/lib/config";
import { AppHeader } from "~/components/layout/app-header";
import { GlobalDialogs } from "~/components/layout/global-dialogs";
import { UpdateRequired, VaultNotice } from "~/components/layout/gates";
import { Paywall } from "~/features/billing/paywall";
import { useEmiReminderSync } from "~/features/emis/emi-notifications";

/**
 * The signed-in app (the website's (app) layout + AppShell): plan lock → payment
 * screen; end-to-end encrypted account → open it on the website; otherwise the
 * tabs and pages, with the dialogs that can open from anywhere.
 */
export default function AppLayout() {
  const user = useAuth((s) => s.user);
  const plan = usePlan();
  const locked = useLocked();
  const vault = useVaultStatus();
  const config = useMobileConfig();
  useBillingEvents();
  // EMI & bill reminders on this phone (not for encrypted accounts, which open on the website).
  useEmiReminderSync(!!user && !user.viaAdmin && !!vault.data && vault.data.state !== "encrypted");

  React.useEffect(() => {
    if (!user || user.viaAdmin) return;
    void registerForPush(true);
    void registerBackgroundSync();
    void scheduleDailyReminder(getNotificationPrefs().daily);
    return startForegroundSync();
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (config.data?.minVersion && versionBelow(APP_VERSION, config.data.minVersion)) return <UpdateRequired />;
  if (vault.data?.state === "encrypted") return <VaultNotice />;
  if (locked && plan) {
    return (
      <View className="flex-1 bg-background">
        <AppHeader />
        <Paywall plan={plan} />
      </View>
    );
  }

  return (
    <>
      <Stack screenOptions={{ header: ({ options }) => <AppHeader back title={options.title} /> }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="budgets" options={{ title: "Budgets" }} />
        <Stack.Screen name="credit-book" options={{ title: "Credit Book" }} />
        <Stack.Screen name="invoices" options={{ title: "Tax invoices" }} />
        <Stack.Screen name="bills" options={{ title: "Bills" }} />
        <Stack.Screen name="income-expense" options={{ title: "Income & Expense" }} />
        <Stack.Screen name="formula-builder" options={{ title: "Formula Builder" }} />
        <Stack.Screen name="settings" options={{ title: "Settings" }} />
        <Stack.Screen name="plans" options={{ title: "Plans & pricing" }} />
        <Stack.Screen name="categories/[id]" options={{ title: "Category" }} />
        <Stack.Screen name="account/[key]" options={{ title: "Account" }} />
      </Stack>
      <GlobalDialogs />
    </>
  );
}
