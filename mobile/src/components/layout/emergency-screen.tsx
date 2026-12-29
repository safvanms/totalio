import * as React from "react";
import { BackHandler, Keyboard, View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { Text } from "~/components/ui";
import { BrandLogo, BrandWordmark } from "~/components/shared/brand";
import { useMobileConfig } from "~/hooks/use-config";

/**
 * Emergency mode (admin › Site), as on the website: while it's on, the app shows
 * only this. The screens stay mounted underneath (covered, untouchable and hidden
 * from screen readers): tearing the root navigator down and rebuilding it when
 * emergency mode ends crashed the app on iOS. When it ends, everything is
 * fetched fresh.
 */
function useEmergency() {
  const e = useMobileConfig().data?.emergency;
  const on = !!e?.on;
  const qc = useQueryClient();
  const wasOn = React.useRef(false);
  React.useEffect(() => {
    if (wasOn.current && !on) void qc.invalidateQueries();
    wasOn.current = on;
  }, [on, qc]);
  return on && e ? e : null;
}

/** Renders its children, covered by the emergency message while emergency mode is on. */
export function EmergencyGate({ children }: { children: React.ReactNode }) {
  const e = useEmergency();
  const on = !!e;
  React.useEffect(() => {
    if (on) Keyboard.dismiss();
  }, [on]);
  // The wrapper is always the same View, so turning emergency mode on or off never remounts the app.
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }} pointerEvents={on ? "none" : "auto"} importantForAccessibility={on ? "no-hide-descendants" : "auto"} accessibilityElementsHidden={on}>
        {children}
      </View>
      {e ? <EmergencyScreen title={e.title} message={e.message} /> : null}
    </View>
  );
}

export function EmergencyScreen({ title, message }: { title: string; message: string }) {
  // Android's back button closes the app rather than going anywhere.
  React.useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      BackHandler.exitApp();
      return true;
    });
    return () => sub.remove();
  }, []);
  return (
    <View accessibilityRole="alert" accessibilityViewIsModal style={{ elevation: 50 }} className="absolute inset-0 z-50 items-center justify-center bg-background px-8">
      <View className="items-center gap-3">
        <BrandLogo size={72} />
        <BrandWordmark className="text-2xl" />
      </View>
      <Text className="mt-10 text-center text-2xl font-semibold tracking-tight">{title}</Text>
      <Text className="mt-3 text-center text-[15px] leading-6 text-muted-foreground">{message}</Text>
      <View className="mt-10 flex-row items-center gap-2">
        <View className="h-2 w-2 rounded-full bg-primary" />
        <Text className="text-xs text-muted-foreground">This screen updates by itself when we&apos;re back.</Text>
      </View>
    </View>
  );
}
