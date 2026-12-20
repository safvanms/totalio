import * as React from "react";
import { Pressable, View, useWindowDimensions } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import Animated, { useAnimatedStyle, withSpring, withTiming } from "react-native-reanimated";
import { Banknote, Ellipsis, LayoutDashboard, Plus, Receipt, Shapes, type LucideIcon } from "lucide-react-native";
import { cn } from "~/lib/utils";
import { useTheme } from "~/lib/theme";
import { useUiStore } from "~/stores/ui-store";
import { useTerms } from "~/hooks/use-terms";
import { Glass, Icon, LIQUID_GLASS, Text } from "~/components/ui";
import type { BottomTabBarProps } from "expo-router/js-tabs";

/*
 * The website's phone navigation (components/layout/app-shell.tsx → BottomBar), in two parts: a floating
 * "liquid glass" pill with the four main tabs (a lens slides to the active one) and a round More button
 * on its own. On iOS 26+ both are the system Liquid Glass. Labels tuck away while scrolling down.
 */
export const TABS: { name: string; label: string; icon: LucideIcon }[] = [
  { name: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { name: "cash", label: "Account", icon: Banknote },
  { name: "expenses", label: "Expenses", icon: Receipt },
  { name: "categories", label: "Categories", icon: Shapes },
];
/** Tab routes reached from More (not in the pill): they light up the More button. */
const MORE = "more";

export function GlassTabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { dark } = useTheme();
  const compact = useUiStore((s) => s.compactBar);
  const terms = useTerms();
  const { width: screen } = useWindowDimensions();
  const total = Math.min(screen - 32, compact ? 304 : 448);
  const round = compact ? 52 : 60;
  const gap = 10;
  const pill = total - round - gap;
  const cell = (pill - 8) / TABS.length;
  const current = state.routes[state.index]?.name;
  const active = TABS.findIndex((t) => t.name === current);
  const moreOn = active < 0;

  const lens = useAnimatedStyle(() => ({ transform: [{ translateX: withSpring(Math.max(0, active) * cell, { damping: 16, stiffness: 180, mass: 0.9 }) }], width: cell }), [active, cell]);
  const pillBox = useAnimatedStyle(() => ({ width: withTiming(pill, { duration: 300 }) }), [pill]);
  const roundBox = useAnimatedStyle(() => ({ width: withTiming(round, { duration: 300 }), height: withTiming(round, { duration: 300 }) }), [round]);
  // The system glass draws its own depth; the fallback needs a shadow to float.
  const shadow = LIQUID_GLASS ? null : { shadowColor: "#0f172a", shadowOpacity: dark ? 0.85 : 0.3, shadowRadius: 20, shadowOffset: { width: 0, height: 14 }, elevation: 12 };
  const lensClass = dark ? "bg-white/10" : "bg-white/80";

  const go = (name: string) => {
    const route = state.routes.find((r) => r.name === name);
    if (!route) return;
    void Haptics.selectionAsync().catch(() => {});
    const e = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
    if (current !== name && !e.defaultPrevented) navigateToTab(route.key);
  };
  const tint = (on: boolean) => (on ? "text-primary" : "text-foreground/60");

  return (
    <View pointerEvents="box-none" className="absolute inset-x-0 bottom-0">
      <LinearGradient pointerEvents="none" colors={["transparent", dark ? "rgba(11,13,20,0.55)" : "rgba(248,249,252,0.7)"]} style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 96 }} />
      <View pointerEvents="box-none" className="flex-row items-center justify-center px-4" style={{ paddingBottom: Math.max(12, insets.bottom), gap }}>
        <Animated.View style={[pillBox, { borderRadius: 999 }, shadow]}>
          <Glass radius={999} blur interactive>
            <View className="flex-row p-1">
              {active >= 0 && (
                <Animated.View pointerEvents="none" style={[lens, { position: "absolute", top: 4, bottom: 4, left: 4, borderRadius: 999 }]} className={lensClass} />
              )}
              {TABS.map((t, i) => {
                const on = i === active;
                const label = t.name === "categories" ? terms.Categories : t.label;
                return (
                  <Pressable
                    key={t.name}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={label}
                    onPress={() => go(t.name)}
                    className={cn("items-center justify-center rounded-full active:scale-90", compact ? "h-11" : "h-[52px]")}
                    style={{ width: cell }}
                  >
                    <Icon as={t.icon} size={22} strokeWidth={on ? 2.25 : 1.9} className={tint(on)} />
                    {!compact && (
                      <Text numberOfLines={1} className={cn("mt-1 px-0.5 text-[10px] font-semibold leading-none tracking-tight", tint(on))}>
                        {label}
                      </Text>
                    )}
                  </Pressable>
                );
              })}
            </View>
          </Glass>
        </Animated.View>

        {/* More: its own round glass button */}
        <Animated.View style={[roundBox, { borderRadius: 999 }, shadow]}>
          <Glass radius={999} blur interactive className="flex-1">
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: moreOn }}
              accessibilityLabel="More"
              onPress={() => go(MORE)}
              className="flex-1 items-center justify-center p-1 active:scale-90"
            >
              <View className={cn("h-full w-full items-center justify-center rounded-full", moreOn && lensClass)}>
                <Icon as={Ellipsis} size={22} strokeWidth={moreOn ? 2.6 : 2.2} className={tint(moreOn)} />
                {!compact && <Text className={cn("mt-1 text-[10px] font-semibold leading-none tracking-tight", tint(moreOn))}>More</Text>}
              </View>
            </Pressable>
          </Glass>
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
