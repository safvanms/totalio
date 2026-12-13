import * as React from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as WebBrowser from "expo-web-browser";
import { PauseCircle } from "lucide-react-native";
import { SITE } from "@/lib/site";
import { Icon, Text } from "~/components/ui";
import { BrandLogo } from "~/components/shared/brand";
import { NoticeBanners } from "~/components/layout/banners";
import { useMobileConfig } from "~/hooks/use-config";
import { API_URL } from "~/lib/config";
import { cn } from "~/lib/utils";

export const openWebPage = (path: string) => WebBrowser.openBrowserAsync(path.startsWith("http") ? path : `${API_URL}${path}`).catch(() => {});

/** The website's (auth) layout on a phone: logo, sign-in pause / admin notices, the form, policy links. */
export function AuthShell({ children }: { children: React.ReactNode }) {
  const config = useMobileConfig();
  const pause = config.data?.pause;
  return (
    <SafeAreaView className="flex-1 bg-background" edges={["top", "bottom"]}>
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerClassName="flex-grow px-5 py-10" keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
          <View className="w-full max-w-[400px] flex-1 justify-center self-center">
            <View className="mb-3 items-center">
              <BrandLogo size={56} />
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
    <Text accessibilityRole="header" className={cn("text-center text-xl font-semibold tracking-tight", className)}>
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
    <View className="mt-6 flex-row flex-wrap justify-center">
      <Text className="text-sm text-muted-foreground">{prompt} </Text>
      <Pressable onPress={onPress} hitSlop={8} accessibilityRole="link">
        <Text className="text-sm font-medium text-primary">{action}</Text>
      </Pressable>
    </View>
  );
}
