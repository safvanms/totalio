import * as React from "react";
import { Linking, Platform, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as WebBrowser from "expo-web-browser";
import { DownloadCloud, ShieldCheck } from "lucide-react-native";
import { Button, Icon, Text } from "~/components/ui";
import { BrandLogo } from "~/components/shared/brand";
import { API_URL } from "~/lib/config";
import { useAuth } from "~/stores/auth-store";

const STORE_URL =
  Platform.OS === "ios"
    ? process.env.EXPO_PUBLIC_APP_STORE_URL || "https://apps.apple.com/app/totalio"
    : process.env.EXPO_PUBLIC_PLAY_STORE_URL || "https://play.google.com/store/apps/details?id=in.totalio.app";

function Gate({ icon, title, children, actions }: { icon: typeof ShieldCheck; title: string; children: React.ReactNode; actions: React.ReactNode }) {
  return (
    <SafeAreaView className="flex-1 bg-background">
      <View className="flex-1 items-center justify-center px-6">
        <BrandLogo size={48} />
        <View className="mt-6 h-12 w-12 items-center justify-center rounded-2xl bg-primary/10">
          <Icon as={icon} size={24} className="text-primary" />
        </View>
        <Text accessibilityRole="header" className="mt-4 text-center text-xl font-semibold tracking-tight">
          {title}
        </Text>
        <Text className="mt-2 max-w-sm text-center text-sm text-muted-foreground">{children}</Text>
        <View className="mt-6 w-full max-w-sm gap-2">{actions}</View>
      </View>
    </SafeAreaView>
  );
}

/** The server asks for a newer app (MOBILE_MIN_VERSION): the API may have changed under this build. */
export function UpdateRequired() {
  return (
    <Gate
      icon={DownloadCloud}
      title="Update Totalio"
      actions={
        <Button size="lg" className="w-full" onPress={() => Linking.openURL(STORE_URL).catch(() => {})}>
          Open the {Platform.OS === "ios" ? "App Store" : "Play Store"}
        </Button>
      }
    >
      This version of the app is no longer supported. Install the latest version to keep your data in sync.
    </Gate>
  );
}

/**
 * Totalio Business end-to-end encryption, the cases the app leaves to the website:
 * the account moved to the General plan (the website turns the data back into
 * normal form once), or it's opened from the admin area.
 */
export function VaultNotice({ downgrade }: { downgrade?: boolean }) {
  const signOut = useAuth((s) => s.signOut);
  return (
    <Gate
      icon={ShieldCheck}
      title={downgrade ? "Finish on the website" : "This account is end-to-end encrypted"}
      actions={
        <>
          <Button size="lg" className="w-full" onPress={() => WebBrowser.openBrowserAsync(`${API_URL}/dashboard`).catch(() => {})}>
            Open Totalio on the web
          </Button>
          <Button variant="outline" size="lg" className="w-full" onPress={() => signOut()}>
            Sign out
          </Button>
        </>
      }
    >
      {downgrade
        ? "Your account is on the General plan now, which doesn't use end-to-end encryption. Open Totalio on the website once and unlock it: your data is turned back into normal form, then the app opens it as usual."
        : "Only the account owner's passphrase unlocks this data."}
    </Gate>
  );
}
