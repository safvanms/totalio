import * as React from "react";
import { View } from "react-native";
import { Tabs } from "expo-router/js-tabs";
import { useSegments } from "expo-router";
import { AppTopInset } from "~/components/layout/app-header";
import { CornerGlow } from "~/components/layout/corner-glow";
import { AddFab, GlassTabBar } from "~/components/layout/tab-bar";
import { useDialogs } from "~/stores/dialog-store";
import { useAddExpenses } from "~/hooks/use-add-expenses";
import { useCategories } from "~/hooks/use-data";
import { useTerms } from "~/hooks/use-terms";
import { useUiStore } from "~/stores/ui-store";

/**
 * The tabs and floating +, as on the website's phone layout (but no header bar: see AppTopInset): the bar shows Dashboard, Account,
 * Expenses and Categories, and a separate More button; Reports is reached from More.
 */
export default function TabsLayout() {
  const segments = useSegments();
  // The tab is the segment after (tabs): Expenses > History still counts as the Expenses tab.
  const tab = segments[segments.indexOf("(tabs)" as never) + 1] ?? "dashboard";
  const { openCash, openCategory } = useDialogs();
  const addExpenses = useAddExpenses();
  const { isPending } = useCategories();
  const t = useTerms();
  const setCompact = useUiStore((s) => s.setCompactBar);
  React.useEffect(() => setCompact(false), [tab, setCompact]);

  const action =
    tab === "cash"
      ? { label: "Add Money", run: () => openCash() }
      : tab === "categories"
        ? { label: `Add ${t.Category}`, run: () => openCategory({ type: "NORMAL" }) }
        : { label: "Add Expenses", run: () => addExpenses() };

  return (
    <View className="flex-1 bg-background">
      {/* Soft colour in the two top corners, behind every tab page (dark theme only) */}
      <CornerGlow />
      <Tabs tabBar={(props) => <GlassTabBar {...props} />} screenOptions={{ header: () => <AppTopInset />, headerTransparent: true, sceneStyle: { backgroundColor: "transparent" } }}>
        <Tabs.Screen name="dashboard" />
        <Tabs.Screen name="cash" />
        <Tabs.Screen name="expenses" />
        <Tabs.Screen name="categories" />
        <Tabs.Screen name="reports" />
        <Tabs.Screen name="more" />
      </Tabs>
      {/* More is a menu: nothing to add there */}
      {tab !== "more" && <AddFab tab={tab} label={action.label} onPress={action.run} disabled={isPending} />}
    </View>
  );
}
