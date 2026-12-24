import * as React from "react";
import { Image } from "expo-image";
import { View } from "react-native";
import { cn } from "~/lib/utils";
import { API_URL } from "~/lib/config";
import { Text } from "~/components/ui";
import { useMobileConfig } from "~/hooks/use-config";
import { kv, KEYS } from "~/lib/storage";

/**
 * The Totalio logo. Served by /api/brand/logo (the admin's festival logo while
 * one is set, otherwise the usual one), with the bundled logo while it loads or offline.
 * The image cache keeps a picture per URL, so the URL carries the server's logo
 * version: a new festival logo (or the usual one coming back) shows on the next
 * config refresh instead of the old cached picture.
 */
export function BrandLogo({ size = 36, className }: { size?: number; className?: string }) {
  const live = useMobileConfig().data?.logoVersion;
  React.useEffect(() => {
    if (live && live !== kv.get(KEYS.logoVersion)) kv.set(KEYS.logoVersion, live);
  }, [live]);
  const version = live ?? kv.get(KEYS.logoVersion) ?? "default";
  return (
    <View className={cn("overflow-hidden", className)} style={{ width: size, height: size, borderRadius: size * 0.22, shadowColor: "#7c32f9", shadowOpacity: 0.3, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } }}>
      <Image
        source={{ uri: `${API_URL}/api/brand/logo?s=${size > 64 ? 256 : 128}&v=${encodeURIComponent(version)}` }}
        placeholder={require("../../../assets/brand-logo.png")}
        cachePolicy="memory-disk"
        contentFit="contain"
        style={{ width: size, height: size }}
        accessibilityIgnoresInvertColors
      />
    </View>
  );
}

/** "Total" + "io" in the brand colour. */
export function BrandWordmark({ className, accentClassName = "text-primary" }: { className?: string; accentClassName?: string }) {
  return (
    <Text className={cn("font-semibold tracking-tight", className)}>
      Total<Text className={cn("font-semibold tracking-tight", className, accentClassName)}>io</Text>
    </Text>
  );
}
