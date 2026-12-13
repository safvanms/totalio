import * as React from "react";
import { Platform, Pressable, View, useWindowDimensions } from "react-native";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import Animated, { useAnimatedStyle, withSpring, withTiming } from "react-native-reanimated";
import { Banknote, BarChart3, LayoutDashboard, Plus, Receipt, Shapes, type LucideIcon } from "lucide-react-native";
import { cn } from "~/lib/utils";
import { useTheme } from "~/lib/theme";
import { useUiStore } from "~/stores/ui-store";
import { useTerms } from "~/hooks/use-terms";
import { Icon, Text } from "~/components/ui";
import type { BottomTabBarProps } from "expo-router/js-tabs";

/*
 * The website's phone navigation (components/layout/app-shell.tsx → BottomBar):
 * a floating "liquid glass" bar with five tabs and a glass lens that slides to
 * the active one; labels tuck away while scrolling down.
 */
export const TABS: { name: string; label: string; icon: LucideIcon }[] = [
  { name: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { name: "cash", label: "Account", icon: Banknote },
  { name: "expenses", label: "Expenses", icon: Receipt },
  { name: "categories", label: "Categories", icon: Shapes },
  { name: "reports", label: "Reports", icon: BarChart3 },
];


export function GlassTabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { dark } = useTheme();
  const compact = useUiStore((s) => s.compactBar);
  const terms = useTerms();
  const { width: screen } = useWindowDimensions();
  const barWidth = Math.min(screen - 32, compact ? 304 : 448);
  const cell = (barWidth - 8) / TABS.length;
  const active = TABS.findIndex((t) => t.name === state.routes[state.index]?.name);

  const lens = useAnimatedStyle(() => ({ transform: [{ translateX: withSpring(Math.max(0, active) * cell, { damping: 16, stiffness: 180, mass: 0.9 }) }], width: cell }), [active, cell]);
  const box = useAnimatedStyle(() => ({ width: withTiming(barWidth, { duration: 300 }) }), [barWidth]);

  return (
    <View pointerEvents="box-none" className="absolute inset-x-0 bottom-0">
      <LinearGradient pointerEvents="none" colors={["transparent", dark ? "rgba(11,13,20,0.55)" : "rgba(248,249,252,0.7)"]} style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 96 }} />
      <View pointerEvents="box-none" className="items-center px-4" style={{ paddingBottom: Math.max(12, insets.bottom) }}>
        <Animated.View
          style={[box, { borderRadius: 999, shadowColor: "#0f172a", shadowOpacity: dark ? 0.85 : 0.3, shadowRadius: 20, shadowOffset: { width: 0, height: 14 }, elevation: 12 }]}
          className={cn("overflow-hidden border p-1", dark ? "border-white/10" : "border-white/60")}
        >
          <BlurView intensity={Platform.OS === "ios" ? 60 : 90} tint={dark ? "systemThinMaterialDark" : "systemThinMaterialLight"} style={{ position: "absolute", inset: 0 }} />
          <View className={cn("absolute inset-0", dark ? "bg-[#1c1f2e]/40" : "bg-white/40")} />
          <View className="flex-row">
            {active >= 0 && (
              <Animated.View
                pointerEvents="none"
                style={[lens, { position: "absolute", top: 0, bottom: 0, left: 0, borderRadius: 999 }]}
                className={dark ? "bg-white/10" : "bg-white/80"}
              />
            )}
            {TABS.map((t, i) => {
              const route = state.routes.find((r) => r.name === t.name);
              const on = i === active;
              const label = t.name === "categories" ? terms.Categories : t.label;
              return (
                <Pressable
                  key={t.name}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={label}
                  onPress={() => {
                    if (!route) return;
                    void Haptics.selectionAsync().catch(() => {});
                    const e = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
                    if (!on && !e.defaultPrevented) navigateToTab(route.key);
                  }}
                  className={cn("items-center justify-center rounded-full active:scale-90", compact ? "h-11" : "h-[52px]")}
                  style={{ width: cell }}
                >
                  <Icon as={t.icon} size={22} strokeWidth={on ? 2.25 : 1.9} className={on ? "text-primary" : "text-foreground/60"} />
                  {!compact && (
                    <Text numberOfLines={1} className={cn("mt-1 px-0.5 text-[10px] font-semibold leading-none tracking-tight", on ? "text-primary" : "text-foreground/60")}>
                      {label}
                    </Text>
                  )}
                </Pressable>
              );
            })}
          </View>
        </Animated.View>
      </View>
    </View>
  );
}

/**
 * The floating + (app-shell.tsx → AddFab): adds what the current tab is about,
 * spelling it out for two seconds after switching tabs, then folding to "+".
 */
export function AddFab({ tab, onPress, label, disabled }: { tab: string; onPress: () => void; label: string; disabled?: boolean }) {
  const insets = useSafeAreaInsets();
  const compact = useUiStore((s) => s.compactBar);
  const [expanded, setExpanded] = React.useState(true);
  React.useEffect(() => {
    setExpanded(true);
    const id = setTimeout(() => setExpanded(false), 2000);
    return () => clearTimeout(id);
  }, [tab]);
  const bottom = Math.max(12, insets.bottom) + (compact ? 60 : 72);
  return (
    <Animated.View style={{ position: "absolute", right: 16, bottom }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        disabled={disabled}
        onPress={() => {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
          onPress();
        }}
        className={cn("flex-row items-center justify-center overflow-hidden active:scale-90", disabled && "opacity-50")}
        // Sized in style, not classes: a fixed 52×52 with radius 26 is a true circle when folded.
        style={{
          height: 52,
          minWidth: 52,
          width: expanded ? undefined : 52,
          borderRadius: 26,
          paddingLeft: expanded ? 15 : 0,
          paddingRight: expanded ? 20 : 0,
          shadowColor: "#4f46e5",
          shadowOpacity: 0.6,
          shadowRadius: 14,
          shadowOffset: { width: 0, height: 10 },
          elevation: 10,
        }}
      >
        <LinearGradient colors={["#6366f1", "#7c3aed"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: "absolute", inset: 0 }} />
        <Icon as={Plus} size={22} strokeWidth={2.5} className="text-white" />
        {expanded && <Text className="ml-2 text-[15px] font-semibold text-white">{label}</Text>}
      </Pressable>
    </Animated.View>
  );
}
