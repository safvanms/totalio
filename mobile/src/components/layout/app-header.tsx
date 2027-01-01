import * as React from "react";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ChevronLeft, CloudOff, RefreshCw } from "lucide-react-native";
import { useTerms } from "~/hooks/use-terms";
import { useOnline } from "~/hooks/use-online";
import { useOutbox, flushOutbox } from "~/lib/outbox";
import { useUiStore } from "~/stores/ui-store";
import { Icon, Text } from "~/components/ui";
import { BrandLogo, BrandWordmark } from "~/components/shared/brand";
import { UserMenu } from "./user-menu";
import { AdminViewBanner, DemoBanner, NoticeBanners, PlanBanner, ServerBanner, SyncBanner } from "./banners";

/**
 * The top of a tab page in the app. Unlike the website's phone view there is no header bar (no logo or
 * avatar: Settings, the guide and Sign out are under More). It floats over the page (headerTransparent), so
 * the page always runs full screen and scrolls under the status bar; the page leaves room at its top
 * (useTabTopInset). With no banner it draws nothing. When a banner (admin view, demo, plan, notices,
 * offline/sync) shows, it is pinned below the status bar on the page background, and the page starts under it.
 */
export function AppTopInset() {
  const insets = useSafeAreaInsets();
  const banners = useUiStore((s) => s.topBanners) > 0;
  const setBanners = useUiStore((s) => s.setTopBanners);
  React.useEffect(() => () => setBanners(0), [setBanners]);
  return (
    <View className={banners ? "bg-background" : undefined} style={{ paddingTop: banners ? insets.top : 0 }}>
      {/* Each banner renders nothing when it has nothing to say, so this is 0 tall without one. */}
      <View onLayout={(e) => setBanners(e.nativeEvent.layout.height)}>
        <AdminViewBanner />
        <DemoBanner />
        <PlanBanner />
        <NoticeBanners />
        <ServerBanner />
        <SyncBanner />
      </View>
    </View>
  );
}

/**
 * The website's phone header: logo + wordmark (Business label) on the left,
 * the account avatar on the right; banners above it. Pages away from the tab
 * bar get a back button and their title instead of the logo, and no avatar.
 */
export function AppHeader({ title, back }: { title?: string; back?: boolean }) {
  const insets = useSafeAreaInsets();
  const t = useTerms();
  const online = useOnline();
  const pending = useOutbox((s) => s.items.length);
  return (
    <View className="border-b border-border bg-background/95" style={{ paddingTop: insets.top }}>
      <AdminViewBanner />
      <DemoBanner />
      <PlanBanner />
      <NoticeBanners />
      <ServerBanner />
      <SyncBanner />
      <View className="h-14 flex-row items-center gap-2 px-4">
        {back ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Back" hitSlop={8} onPress={() => (router.canGoBack() ? router.back() : router.replace("/dashboard"))} className="-ml-2 h-10 w-10 items-center justify-center rounded-lg active:bg-accent">
            <Icon as={ChevronLeft} size={24} className="text-foreground" />
          </Pressable>
        ) : null}
        {back && title ? (
          <Text numberOfLines={1} accessibilityRole="header" className="flex-1 text-[17px] font-semibold">
            {title}
          </Text>
        ) : (
          <Pressable accessibilityLabel={`${t.appName} home`} onPress={() => router.navigate("/dashboard")} className="min-w-0 flex-1 flex-row items-center gap-2.5">
            <BrandLogo size={36} />
            <View className="min-w-0">
              <BrandWordmark className="text-[17px]" />
              {t.business ? <Text className="text-[12px] font-semibold uppercase tracking-[1.5px] text-primary">Business</Text> : null}
            </View>
          </Pressable>
        )}
        {!online || pending ? (
          <Pressable accessibilityLabel={online ? "Sync now" : "Offline"} onPress={() => online && void flushOutbox()} className="h-9 w-9 items-center justify-center rounded-full bg-muted">
            <Icon as={online ? RefreshCw : CloudOff} size={16} className="text-muted-foreground" />
          </Pressable>
        ) : null}
        {/* Pages opened from a tab (Budgets, Savings, Settings…) show only Back and their title, like a native app. */}
        {back ? null : <UserMenu />}
      </View>
    </View>
  );
}
