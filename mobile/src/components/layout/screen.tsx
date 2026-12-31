import * as React from "react";
import { RefreshControl, ScrollView, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewProps } from "react-native";
import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import { useScrollToTop } from "expo-router";
import { cn } from "~/lib/utils";
import { useTheme } from "~/lib/theme";
import { useUiStore } from "~/stores/ui-store";

/**
 * Tucks the tab bar away while scrolling down and brings it back when scrolling
 * up or near the top/bottom (the website's CompactBarWatcher). Use for any
 * scrolling list on a tab page: onScroll={useCompactOnScroll()}.
 */
export function useCompactOnScroll() {
  const set = useUiStore((s) => s.setCompactBar);
  const last = React.useRef(0);
  return React.useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
      const y = contentOffset.y;
      const nearBottom = layoutMeasurement.height + y >= contentSize.height - 24;
      if (y < 48 || nearBottom) set(false);
      else if (y - last.current > 6) set(true);
      else if (last.current - y > 6) set(false);
      last.current = y;
    },
    [set],
  );
}

/** Pull to refresh: refetches every query on screen. */
export function useRefresh() {
  const qc = useQueryClient();
  const [refreshing, setRefreshing] = React.useState(false);
  const onRefresh = React.useCallback(async () => {
    setRefreshing(true);
    try {
      await qc.refetchQueries({ type: "active" });
    } finally {
      setRefreshing(false);
    }
  }, [qc]);
  return { refreshing, onRefresh };
}

/**
 * For a ScrollView/FlatList refreshControl prop. On Android the scroll view clones this
 * element with its content as children (plus a style), so every prop must reach
 * RefreshControl: dropping them leaves the list blank.
 */
export function AppRefreshControl(props: Omit<React.ComponentProps<typeof RefreshControl>, "refreshing" | "onRefresh">) {
  const { refreshing, onRefresh } = useRefresh();
  const { colors } = useTheme();
  return <RefreshControl tintColor={colors.primary} colors={[colors.primary]} {...props} refreshing={refreshing} onRefresh={onRefresh} />;
}

/**
 * A page body: padded like the website's <main> on phones (px-4 pt-5 pb-40, so
 * the floating tab bar and + button never cover the end), pull to refresh, and
 * the tab bar tucking away while scrolling. Tapping the tab it is on again scrolls it back to the top,
 * as in WhatsApp and other apps.
 */
export function Screen({ children, className, contentClassName, refresh = true, tabs = true, ref, ...props }: ScrollViewProps & { ref?: React.Ref<React.ComponentRef<typeof ScrollView>>; className?: string; contentClassName?: string; refresh?: boolean; tabs?: boolean; children: React.ReactNode }) {
  const onScroll = useCompactOnScroll();
  const { refreshing, onRefresh } = useRefresh();
  const own = React.useRef<React.ComponentRef<typeof ScrollView>>(null);
  useScrollToTop(own);
  const setRef = React.useCallback(
    (node: React.ComponentRef<typeof ScrollView> | null) => {
      own.current = node;
      if (typeof ref === "function") ref(node);
      else if (ref) (ref as React.RefObject<typeof node>).current = node;
    },
    [ref],
  );
  const { colors } = useTheme();
  useIsFetching(); // keeps the spinner in step with background refreshes
  return (
    <ScrollView
      ref={setRef}
      className={cn("flex-1", className)}
      contentContainerClassName={cn("px-4 pt-5", tabs ? "pb-40" : "pb-16", contentClassName)}
      keyboardShouldPersistTaps="handled"
      onScroll={tabs ? onScroll : undefined}
      scrollEventThrottle={32}
      refreshControl={refresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} /> : undefined}
      {...props}
    >
      {children}
    </ScrollView>
  );
}
