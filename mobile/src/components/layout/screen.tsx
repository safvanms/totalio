import * as React from "react";
import { RefreshControl, ScrollView, View, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewProps } from "react-native";
import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import { useScrollToTop } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MotionScope } from "~/components/ui/motion";
import { Easing, cancelAnimation, scrollTo, useAnimatedReaction, useAnimatedRef, useSharedValue, withTiming } from "react-native-reanimated";
import { cn } from "~/lib/utils";
import { useTheme } from "~/lib/theme";
import { useUiStore } from "~/stores/ui-store";
import { PeriodProvider } from "~/lib/period";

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

/**
 * The room a tab page leaves at its top: the status bar, plus any banner pinned under it. Tab pages run
 * full screen (the header floats over them), so their content scrolls up under the status bar.
 */
export function useTabTopInset() {
  const top = useSafeAreaInsets().top;
  const banners = useUiStore((s) => s.topBanners);
  return top + banners;
}

/** Pull to refresh: fetches everything again (what is on screen now, the rest when next opened). */
export function useRefresh() {
  const qc = useQueryClient();
  const [refreshing, setRefreshing] = React.useState(false);
  const onRefresh = React.useCallback(async () => {
    setRefreshing(true);
    try {
      await qc.invalidateQueries();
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
 * Tapping the tab a page is on again glides it back to the top. The glide runs on the UI thread
 * with an iOS-like ease, so it stays smooth while the tab bar and the page re-render, and a touch
 * stops it. Attach ref (with any other ref), call track() from onScroll and stop() from onScrollBeginDrag.
 */
export function useGlideToTop() {
  const ref = useAnimatedRef<ScrollView>();
  const at = useSharedValue(0);
  const y = useSharedValue(-1);
  useAnimatedReaction(
    () => y.get(),
    (v) => {
      if (v >= 0) scrollTo(ref, 0, v, false);
    },
  );
  // useScrollToTop calls scrollTo on this when the tab is tapped again (and only then).
  const target = React.useMemo(
    () => ({
      current: {
        scrollTo: () => {
          const from = at.get();
          if (from <= 1) return;
          y.set(from);
          y.set(
            // Ease in and out (the standard platform curve): starts gently, glides, settles softly at the top.
            // Longer pages get a little more time so the middle never looks like a jump.
            withTiming(0, { duration: Math.round(Math.min(850, 420 + Math.sqrt(from) * 6)), easing: Easing.bezier(0.4, 0, 0.2, 1) }, () => {
              y.set(-1);
            }),
          );
        },
      },
    }),
    [at, y],
  );
  useScrollToTop(target);
  return React.useMemo(
    () => ({
      ref,
      track: (e: NativeSyntheticEvent<NativeScrollEvent>) => at.set(e.nativeEvent.contentOffset.y),
      stop: () => {
        cancelAnimation(y);
        y.set(-1);
      },
    }),
    [ref, at, y],
  );
}

/**
 * A page body: padded like the website's <main> on phones (px-4 pt-5 pb-40, so
 * the floating tab bar and + button never cover the end), pull to refresh, and
 * the tab bar tucking away while scrolling. Tapping the tab it is on again scrolls it back to the top,
 * as in WhatsApp and other apps.
 */
export function Screen({ children, className, contentClassName, refresh = true, tabs = true, period, ref, onScroll: onScrollProp, onScrollBeginDrag, ...props }: ScrollViewProps & { ref?: React.Ref<React.ComponentRef<typeof ScrollView>>; className?: string; contentClassName?: string; refresh?: boolean; tabs?: boolean; /** The page's date range in words, for empty charts and lists (periodWords) */ period?: string; children: React.ReactNode }) {
  const onScroll = useCompactOnScroll();
  const { refreshing, onRefresh } = useRefresh();
  const glide = useGlideToTop();
  const setRef = React.useCallback(
    (node: React.ComponentRef<typeof ScrollView> | null) => {
      glide.ref(node);
      if (typeof ref === "function") ref(node);
      else if (ref) (ref as React.RefObject<typeof node>).current = node;
    },
    [ref, glide],
  );
  const { colors } = useTheme();
  const topInset = useTabTopInset();
  useIsFetching(); // keeps the spinner in step with background refreshes
  // MotionScope sits outside the ScrollView: inside, it would become the ScrollView's only child, and
  // stickyHeaderIndices={[0]} would then pin the whole page (nothing below could scroll into view).
  return (
    <PeriodProvider words={period}>
    <MotionScope>
    <ScrollView
      ref={setRef}
      className={cn("flex-1", className)}
      contentContainerClassName={cn("px-4 pt-5", tabs ? "pb-40" : "pb-16", contentClassName)}
      keyboardShouldPersistTaps="handled"
      onScroll={(e) => {
        glide.track(e);
        if (tabs) onScroll(e);
        onScrollProp?.(e);
      }}
      onScrollBeginDrag={(e) => {
        glide.stop();
        onScrollBeginDrag?.(e);
      }}
      scrollEventThrottle={32}
      refreshControl={refresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} progressViewOffset={tabs ? topInset : undefined} /> : undefined}
      {...props}
    >
      {/* Tab pages: room for the status bar, inside the scroll so the page slides up under it. */}
      {tabs && topInset > 0 ? <View style={{ height: topInset }} /> : null}
      {children}
    </ScrollView>
    </MotionScope>
    </PeriodProvider>
  );
}
