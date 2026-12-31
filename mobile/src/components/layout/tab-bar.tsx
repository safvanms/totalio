import * as React from "react";
import { Pressable, View, useWindowDimensions } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import Animated, { Easing, interpolate, useAnimatedStyle, useDerivedValue, useSharedValue, withSpring, withTiming, type SharedValue } from "react-native-reanimated";
import { Gesture, GestureDetector, State } from "react-native-gesture-handler";
import { GlassView } from "expo-glass-effect";
import { scheduleOnRN } from "react-native-worklets";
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
 *
 * Like WhatsApp's bar, the pill can be pressed and dragged: the lens swells into a magnifying glass bubble
 * that follows the finger (a tick each time it crosses a tab, the icon under it grows), and letting go
 * opens the tab it is over. A plain tap does the same in one go.
 */
export const TABS: { name: string; label: string; icon: LucideIcon }[] = [
  { name: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { name: "cash", label: "Account", icon: Banknote },
  { name: "expenses", label: "Expenses", icon: Receipt },
  { name: "categories", label: "Categories", icon: Shapes },
];
/** Tab routes reached from More (not in the pill): they light up the More button. */
const MORE = "more";
/** The lens moving to a tab: quick and settled, with only a hint of overshoot (it used to float and wobble). */
const SLIDE = { damping: 28, stiffness: 340, mass: 0.8 } as const;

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

  // The lens: where it sits (x, from the pill's inner left edge) and how far it is pressed (0 → 1).
  const x = useSharedValue(Math.max(0, active) * cell);
  const pressed = useSharedValue(0);
  const hover = useSharedValue(-1);
  // Tab to tab: the lens slides over. Back from More (no lens showing): it simply appears on the new tab.
  const prev = React.useRef(active);
  React.useEffect(() => {
    const from = prev.current;
    prev.current = active;
    if (active < 0) return;
    if (from < 0) x.set(active * cell);
    else x.set(withSpring(active * cell, SLIDE));
  }, [active, cell, x]);
  // At rest: the soft fill on the current tab. Pressed: it hands over to the swelling glass bubble.
  const lens = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }], width: cell, opacity: (active >= 0 ? 1 : 0) * (1 - pressed.value) }), [active, cell]);
  const bubble = useAnimatedStyle(
    () => ({
      width: cell,
      opacity: pressed.value,
      transform: [{ translateX: x.value }, { scaleX: 1 + 0.22 * pressed.value }, { scaleY: 1 + 0.42 * pressed.value }],
    }),
    [cell],
  );
  // The pill and the More circle share one height (round), so they stay level when the bar folds.
  const pillBox = useAnimatedStyle(() => ({ width: withTiming(pill, { duration: 300 }), height: withTiming(round, { duration: 300 }) }), [pill, round]);
  const roundBox = useAnimatedStyle(() => ({ width: withTiming(round, { duration: 300 }), height: withTiming(round, { duration: 300 }) }), [round]);
  // The system glass draws its own depth; the fallback needs a shadow to float.
  const shadow = LIQUID_GLASS ? null : { shadowColor: "#0f172a", shadowOpacity: dark ? 0.85 : 0.3, shadowRadius: 20, shadowOffset: { width: 0, height: 14 }, elevation: 12 };
  const lensClass = dark ? "bg-white/10" : "bg-white/80";

  const go = (name: string, haptic = true) => {
    const route = state.routes.find((r) => r.name === name);
    if (!route) return;
    if (haptic) void Haptics.selectionAsync().catch(() => {});
    const e = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
    if (current !== name && !e.defaultPrevented) navigateToTab(route.key);
  };
  const tint = (on: boolean) => (on ? "text-primary" : "text-foreground/60");
  const tick = () => void Haptics.selectionAsync().catch(() => {});
  const pick = (i: number) => {
    const t = TABS[i];
    if (t) go(t.name, false);
    else if (active >= 0) x.set(withSpring(active * cell, SLIDE));
  };

  // Press and drag across the pill (x is measured from the pill's edge; the cells start 4pt in).
  const drag = React.useMemo(() => {
    const max = (TABS.length - 1) * cell;
    const at = (px: number) => {
      "worklet";
      return Math.min(max, Math.max(0, px - 4 - cell / 2));
    };
    const indexAt = (px: number) => {
      "worklet";
      return Math.round(at(px) / cell);
    };
    return Gesture.Pan()
      .minDistance(0)
      .shouldCancelWhenOutside(false)
      .onBegin((e) => {
        pressed.set(withSpring(1, { damping: 14, stiffness: 260 }));
        x.set(withSpring(at(e.x), { damping: 18, stiffness: 260 }));
        hover.set(indexAt(e.x));
        scheduleOnRN(tick);
      })
      .onUpdate((e) => {
        x.set(withSpring(at(e.x), { damping: 22, stiffness: 520, mass: 0.6 }));
        const i = indexAt(e.x);
        if (i !== hover.get()) {
          hover.set(i);
          scheduleOnRN(tick);
        }
      })
      .onFinalize((e) => {
        pressed.set(withSpring(0, { damping: 16, stiffness: 220 }));
        const i = indexAt(e.x);
        hover.set(-1);
        // Lifted (a tap or the end of a drag) opens the tab under the finger; an interrupted touch puts the lens back.
        const lifted = e.state === State.END || e.state === State.FAILED;
        x.set(withSpring(i * cell, SLIDE));
        scheduleOnRN(pick, lifted ? i : -1);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cell, active, current]);

  return (
    <View pointerEvents="box-none" className="absolute inset-x-0 bottom-0">
      <LinearGradient pointerEvents="none" colors={["transparent", dark ? "rgba(11,13,20,0.55)" : "rgba(248,249,252,0.7)"]} style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 96 }} />
      <View pointerEvents="box-none" className="flex-row items-center justify-center px-4" style={{ paddingBottom: Math.max(12, insets.bottom), gap }}>
        <GestureDetector gesture={drag}>
          <Animated.View style={[pillBox, { borderRadius: 999 }, shadow]}>
            <Glass radius={999} blur interactive className="flex-1">
              <View className="flex-1 flex-row p-1">
                <Animated.View pointerEvents="none" style={[lens, { position: "absolute", top: 4, bottom: 4, left: 4, borderRadius: 999 }]} className={lensClass} />
                {TABS.map((t, i) => {
                  const on = i === active;
                  const label = t.name === "categories" ? terms.Categories : t.label;
                  return (
                    <TabCell key={t.name} index={i} cell={cell} x={x} pressed={pressed} label={label} selected={on} onActivate={() => go(t.name)}>
                      <Icon as={t.icon} size={22} strokeWidth={on ? 2.25 : 1.9} className={tint(on)} />
                      {!compact && (
                        <Text numberOfLines={1} className={cn("mt-1 px-0.5 text-[11px] font-semibold leading-none tracking-tight", tint(on))}>
                          {label}
                        </Text>
                      )}
                    </TabCell>
                  );
                })}
              </View>
            </Glass>
            {/* The pressed lens: a glass bubble that swells past the pill's edges, as in WhatsApp */}
            <Animated.View pointerEvents="none" style={[bubble, { position: "absolute", top: 4, bottom: 4, left: 4, borderRadius: 999 }, BUBBLE_SHADOW]}>
              {LIQUID_GLASS ? (
                <GlassView glassEffectStyle="clear" colorScheme={dark ? "dark" : "light"} style={{ flex: 1, borderRadius: 999, overflow: "hidden" }} />
              ) : (
                <View className={cn("flex-1 rounded-full border", dark ? "border-white/25 bg-white/15" : "border-white bg-white/55")} />
              )}
            </Animated.View>
          </Animated.View>
        </GestureDetector>

        {/* More: its own round glass button */}
        <Animated.View style={[roundBox, { borderRadius: 999 }, shadow]}>
          <Glass radius={999} blur interactive className="flex-1">
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: moreOn }}
              accessibilityLabel="More"
              onPress={() => go(MORE)}
              className="flex-1 items-center justify-center active:scale-90"
            >
              {/* Chosen: the same inset oval as the pill's lens, with the glass showing round it */}
              {moreOn ? <View pointerEvents="none" className={cn("absolute inset-[5px] rounded-full", lensClass, !dark && "border border-black/5")} /> : null}
              <View className="items-center justify-center">
                <Icon as={Ellipsis} size={22} strokeWidth={moreOn ? 2.6 : 2.2} className={tint(moreOn)} />
                {!compact && <Text className={cn("mt-1 text-[11px] font-semibold leading-none tracking-tight", tint(moreOn))}>More</Text>}
              </View>
            </Pressable>
          </Glass>
        </Animated.View>
      </View>
    </View>
  );
}

const BUBBLE_SHADOW = { shadowColor: "#0f172a", shadowOpacity: 0.25, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } };

/**
 * One tab in the pill. Touches are handled by the pill's drag gesture; this draws the icon and label,
 * growing them as the pressed lens passes over (like a magnifier), and is the tab for screen readers.
 */
function TabCell({ index, cell, x, pressed, label, selected, onActivate, children }: { index: number; cell: number; x: SharedValue<number>; pressed: SharedValue<number>; label: string; selected: boolean; onActivate: () => void; children: React.ReactNode }) {
  const grow = useAnimatedStyle(() => {
    const near = Math.max(0, 1 - Math.abs(x.value - index * cell) / cell);
    return { transform: [{ scale: 1 + 0.18 * near * pressed.value }] };
  }, [index, cell]);
  return (
    <Animated.View
      accessible
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      accessibilityActions={[{ name: "activate" }]}
      onAccessibilityAction={(e) => e.nativeEvent.actionName === "activate" && onActivate()}
      className="items-center justify-center"
      style={[{ width: cell }, grow]}
    >
      {children}
    </Animated.View>
  );
}

/**
 * The floating + (app-shell.tsx → AddFab): adds what the current tab is about,
 * spelling it out for two seconds after switching tabs, then folding to "+".
 * The fold is animated: the label is measured off-screen, the width eases between
 * the circle and the full pill, and the label fades with it. The + stays put
 * (15pt from the left in both states), so only the right edge moves.
 */
const FAB = 52;
const FAB_PAD_LEFT = 15;
const FAB_PAD_RIGHT = 20;
const FAB_ICON = 22;
const FAB_GAP = 8;
const FAB_EASE = Easing.bezier(0.33, 1, 0.68, 1);

export function AddFab({ tab, onPress, label, disabled }: { tab: string; onPress: () => void; label: string; disabled?: boolean }) {
  const insets = useSafeAreaInsets();
  const compact = useUiStore((s) => s.compactBar);
  // Open on every tab change; two seconds later that tab is marked folded.
  const [foldedTab, setFoldedTab] = React.useState<string | null>(null);
  const expanded = foldedTab !== tab;
  const [labelW, setLabelW] = React.useState(0);
  React.useEffect(() => {
    const id = setTimeout(() => setFoldedTab(tab), 2000);
    return () => {
      clearTimeout(id);
      setFoldedTab(null);
    };
  }, [tab]);
  const full = labelW > 0 ? Math.ceil(FAB_PAD_LEFT + FAB_ICON + FAB_GAP + labelW + FAB_PAD_RIGHT) : FAB;
  const open = useDerivedValue(() => withTiming(expanded ? 1 : 0, { duration: 380, easing: FAB_EASE }), [expanded]);
  const box = useAnimatedStyle(() => ({ width: interpolate(open.value, [0, 1], [FAB, full]) }), [full]);
  // The label goes before the edge reaches it on the way in, and arrives after the pill has opened.
  const text = useAnimatedStyle(() => ({ opacity: interpolate(open.value, [0, 0.55, 1], [0, 0.15, 1]) }));
  const bottom = Math.max(12, insets.bottom) + (compact ? 60 : 72);
  return (
    <>
      {/* Off-screen copy of the label, only to measure its width */}
      <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ position: "absolute", left: 0, top: -200, opacity: 0 }}>
        <Text numberOfLines={1} onLayout={(e) => setLabelW(e.nativeEvent.layout.width)} className="text-[15px] font-semibold">
          {label}
        </Text>
      </View>
      <Animated.View
        style={[
          { position: "absolute", right: 16, bottom, height: FAB, borderRadius: FAB / 2 },
          { shadowColor: "#4f46e5", shadowOpacity: 0.6, shadowRadius: 14, shadowOffset: { width: 0, height: 10 }, elevation: 10 },
          box,
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          disabled={disabled}
          onPress={() => {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
            onPress();
          }}
          className={cn("flex-1 flex-row items-center overflow-hidden active:scale-90", disabled && "opacity-50")}
          style={{ borderRadius: FAB / 2, paddingLeft: FAB_PAD_LEFT }}
        >
          <LinearGradient colors={["#6366f1", "#7c3aed"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: "absolute", inset: 0 }} />
          <Icon as={Plus} size={FAB_ICON} strokeWidth={2.5} className="text-white" />
          <Animated.View style={[{ marginLeft: FAB_GAP }, text]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            <Text numberOfLines={1} className="text-[15px] font-semibold text-white" style={{ width: labelW || undefined }}>
              {label}
            </Text>
          </Animated.View>
        </Pressable>
      </Animated.View>
    </>
  );
}
