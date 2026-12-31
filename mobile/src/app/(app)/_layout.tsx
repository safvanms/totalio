import * as React from "react";
import { ActivityIndicator, View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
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
import { useMoneyReminderSync } from "~/features/reminders/money-reminders";
import { VaultUnlockScreen } from "~/features/vault/unlock-screen";
import { startVaultSession } from "~/lib/vault";
import { useVaultStore } from "@/stores/vault-store";
import { AppErrorBoundary } from "~/components/layout/crash-guard";
import { WidgetSync } from "~/widgets/use-widget-sync";

// A screen that throws while drawing: a "try again" screen inside the app (header, sign-in and data kept).
export { AppErrorBoundary as ErrorBoundary };

/**
 * The signed-in app (the website's (app) layout + AppShell): plan lock → payment
 * screen; end-to-end encrypted account → its passphrase unlocks it (same keys as
 * the website and every other device); otherwise the
 * tabs and pages, with the dialogs that can open from anywhere.
 */
export default function AppLayout() {
  const user = useAuth((s) => s.user);
  const plan = usePlan();
  const locked = useLocked();
  const vaultQuery = useVaultStatus();
  const qc = useQueryClient();
  // Only this account's status counts: one left from another account signed in on this phone
  // (encrypted or not) would ask the wrong account for a passphrase, or show encrypted data as empty.
  const foreign = !!vaultQuery.data?.userId && !!user && vaultQuery.data.userId !== user.id;
  const vault = { data: foreign ? undefined : vaultQuery.data };
  const refetchedFor = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!foreign || !user) return;
    const pair = `${user.id}:${vaultQuery.data?.userId}`;
    if (refetchedFor.current === pair) return;
    refetchedFor.current = pair;
    void qc.invalidateQueries({ queryKey: ["vault-status"] });
  }, [foreign, user?.id, vaultQuery.data?.userId]); // eslint-disable-line react-hooks/exhaustive-deps
  const config = useMobileConfig();
  const vaultUser = useVaultStore((s) => s.userId);
  const vaultKey = useVaultStore((s) => s.key);
  const restoring = useVaultStore((s) => s.restoring);
  useBillingEvents();
  const encrypted = vault.data?.state === "encrypted";
  // The store knows this account's encryption before any data query runs (they decrypt when it's on).
  const vaultLoaded = !!user && vaultUser === user.id && !restoring;
  const vaultReady = !!vault.data && vaultLoaded && (!encrypted || !!vaultKey);
  React.useEffect(() => {
    if (user && vault.data) void startVaultSession(user.id, vault.data);
  }, [user?.id, vault.data]); // eslint-disable-line react-hooks/exhaustive-deps
  // EMI & bill reminders on this phone (encrypted accounts: once unlocked).
  useEmiReminderSync(!!user && !user.viaAdmin && vaultReady);
  // Savings, loan and Credit Book reminders on this phone (same conditions).
  useMoneyReminderSync(!!user && !user.viaAdmin && vaultReady);

  React.useEffect(() => {
    if (!user || user.viaAdmin) return;
    void registerForPush(true);
    void registerBackgroundSync();
    void scheduleDailyReminder(getNotificationPrefs().daily);
    return startForegroundSync();
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (config.data?.minVersion && versionBelow(APP_VERSION, config.data.minVersion)) return <UpdateRequired />;
  // Right after signing in nothing is cached: wait to learn whether the account is encrypted before
  // any screen loads data. (Loading it first read an encrypted account's rows as blank, so it looked
  // empty until the app was reopened.) If the check fails (offline), carry on as before.
  if (!vault.data && !vaultQuery.isError) return <View className="flex-1 bg-background" />;
  if (encrypted) {
    if (user?.viaAdmin || vault.data?.downgrade) return <VaultNotice downgrade={vault.data?.downgrade} />;
    if (!vaultLoaded) {
      return (
        <View className="flex-1 items-center justify-center bg-background">
          <ActivityIndicator />
        </View>
      );
    }
    if (!vaultKey) return <VaultUnlockScreen />;
  } else if (foreign || (vault.data && !vaultLoaded)) {
    // Plain account: the store learns that in the same render pass.
    return <View className="flex-1 bg-background" />;
  }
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
      {/* Home-screen widgets: never while an admin is looking inside someone's account */}
      {user && !user.viaAdmin ? <WidgetSync /> : null}
      <Stack screenOptions={{ header: ({ options }) => <AppHeader back title={options.title} /> }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="budgets" options={{ title: "Budgets" }} />
        <Stack.Screen name="credit-book" options={{ title: "Credit Book" }} />
        <Stack.Screen name="invoices" options={{ title: "Tax invoices" }} />
        <Stack.Screen name="bills" options={{ title: "Bills" }} />
        <Stack.Screen name="income-expense" options={{ title: "Income & Expense" }} />
        <Stack.Screen name="formula-builder" options={{ title: "Formula Builder" }} />
        {/* One screen per section (?s=…), so going back from a section, by any means, lands on the Settings menu */}
        <Stack.Screen name="settings" options={{ title: "Settings" }} getId={({ params }) => (params as { s?: string } | undefined)?.s ?? "menu"} />
        <Stack.Screen name="plans" options={{ title: "Plans & pricing" }} />
        <Stack.Screen name="categories/[id]" options={{ title: "Category" }} />
        <Stack.Screen name="account/[key]" options={{ title: "Account" }} />
      </Stack>
      <GlobalDialogs />
    </>
  );
}
