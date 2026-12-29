import * as React from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import * as WebBrowser from "expo-web-browser";
import { LinearGradient } from "expo-linear-gradient";
import { PauseCircle, type LucideIcon } from "lucide-react-native";
import { SITE } from "@/lib/site";
import { Icon, Text } from "~/components/ui";
import { BrandLogo } from "~/components/shared/brand";
import { NoticeBanners } from "~/components/layout/banners";
import { useMobileConfig } from "~/hooks/use-config";
import { API_URL } from "~/lib/config";
import { cn } from "~/lib/utils";
import { useTheme } from "~/lib/theme";

export const openWebPage = (path: string) => WebBrowser.openBrowserAsync(path.startsWith("http") ? path : `${API_URL}${path}`).catch(() => {});

/** Soft violet glows in the corners behind the sign-in screens (same look as the website on a phone). */
function AuthBackdrop() {
  const { dark } = useTheme();
  const a = dark ? 0.35 : 0.42;
  const glows = [
    { id: "tl", cx: "0%", cy: "0%", r: "75%", color: "#8b5cf6", o: a },
    { id: "br", cx: "100%", cy: "100%", r: "70%", color: "#6366f1", o: a * 0.85 },
    { id: "tr", cx: "100%", cy: "20%", r: "45%", color: "#a78bfa", o: a * 0.35 },
  ];
  return (
    <View pointerEvents="none" className="absolute inset-0" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width="100%" height="100%">
        <Defs>
          {glows.map((g) => (
            <RadialGradient key={g.id} id={g.id} cx={g.cx} cy={g.cy} rx={g.r} ry={g.r} fx={g.cx} fy={g.cy} gradientUnits="objectBoundingBox">
              <Stop offset="0" stopColor={g.color} stopOpacity={g.o} />
              <Stop offset="0.55" stopColor={g.color} stopOpacity={g.o * 0.35} />
              <Stop offset="1" stopColor={g.color} stopOpacity={0} />
            </RadialGradient>
          ))}
        </Defs>
        {glows.map((g) => (
          <Rect key={g.id} x="0" y="0" width="100%" height="100%" fill={`url(#${g.id})`} />
        ))}
      </Svg>
    </View>
  );
}

/** An icon in white on the logo's violet gradient (public/brand/loader.svg), the size of the logo. */
export function BrandIconTile({ icon, size = 72 }: { icon: LucideIcon; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.22, shadowColor: "#7c32f9", shadowOpacity: 0.3, shadowRadius: 10, shadowOffset: { width: 0, height: 5 }, elevation: 6 }}>
      <LinearGradient
        colors={["#6366F1", "#8B5CF6", "#7C3AED"]}
        locations={[0, 0.55, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ flex: 1, borderRadius: size * 0.22, alignItems: "center", justifyContent: "center" }}
      >
        <Icon as={icon} size={size * 0.47} color="#fff" strokeWidth={2} />
      </LinearGradient>
    </View>
  );
}

/** Sizes shared by the sign-in forms: taller, rounder fields and buttons. */
export const AUTH_INPUT = "h-[52px] rounded-xl px-4";
export const AUTH_BUTTON = "h-[52px] rounded-xl";

/** The website's (auth) layout on a phone: logo, sign-in pause / admin notices, the form, policy links. */
export function AuthShell({ children, icon }: { children: React.ReactNode; /** In place of the logo: this icon in white on the logo's violet */ icon?: LucideIcon }) {
  const config = useMobileConfig();
  const pause = config.data?.pause;
  return (
    <SafeAreaView className="flex-1 bg-background" edges={["top", "bottom"]}>
      <AuthBackdrop />
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerClassName="flex-grow px-5 py-10" keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
          <View className="w-full max-w-[400px] flex-1 justify-center self-center">
            <View className="mb-5 items-center">
              {icon ? <BrandIconTile icon={icon} /> : <BrandLogo size={72} />}
            </View>
            {pause?.paused ? (
              <View accessibilityRole="alert" className="mb-4 flex-row gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-3">
                <Icon as={PauseCircle} size={16} className="mt-0.5 text-amber-700 dark:text-amber-200" />
                <Text className="flex-1 text-sm text-amber-900 dark:text-amber-200">{pause.message}</Text>
              </View>
            ) : null}
            <NoticeBanners variant="card" className="mb-4" />
            {children}
          </View>
          <View className="mt-10">
            <Text className="text-center text-xs text-muted-foreground">
              © {new Date().getFullYear()} {SITE.name}
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function AuthTitle({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <Text accessibilityRole="header" className={cn("text-center text-[28px] font-bold leading-9 tracking-tight", className)}>
      {children}
    </Text>
  );
}

export function AuthSubtitle({ children, className }: { children: React.ReactNode; className?: string }) {
  return <Text className={cn("mt-1.5 text-center text-sm text-muted-foreground", className)}>{children}</Text>;
}

export function FormError({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <View accessibilityRole="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2">
      <Text className="text-sm text-destructive">{message}</Text>
    </View>
  );
}

/** "New to Totalio? Create an account" style footer line. */
export function AuthSwitch({ prompt, action, onPress }: { prompt: string; action: string; onPress: () => void }) {
  return (
    <View className="mt-7 flex-row flex-wrap justify-center">
      <Text className="text-[15px] text-muted-foreground">{prompt} </Text>
      <Pressable onPress={onPress} hitSlop={8} accessibilityRole="link">
        <Text className="text-[15px] font-semibold text-primary">{action}</Text>
      </Pressable>
    </View>
  );
}
