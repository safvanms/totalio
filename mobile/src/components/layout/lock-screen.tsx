import * as React from "react";
import { View } from "react-native";
import { Fingerprint, Lock } from "lucide-react-native";
import { useLock } from "~/stores/lock-store";
import { useAuth } from "~/stores/auth-store";
import { Button, Icon, Text } from "~/components/ui";
import { BrandLogo } from "~/components/shared/brand";

/** Covers the app while locked (biometrics) or while in the app switcher (privacy screen). */
export function LockOverlay() {
  const locked = useLock((s) => s.locked && s.prefs.enabled);
  const covered = useLock((s) => s.covered);
  const unlock = useLock((s) => s.unlock);
  const failed = useLock((s) => s.failed);
  const signedIn = useAuth((s) => s.status === "signedIn" || s.status === "verify");
  const signOut = useAuth((s) => s.signOut);
  const tried = React.useRef(false);
  React.useEffect(() => {
    // Ask by itself once per lock; after a cancel or a failure, wait for the Unlock button
    // (otherwise closing the Face ID prompt would bring it straight back).
    if (locked && signedIn && !covered && !failed && !tried.current) {
      tried.current = true;
      void unlock().finally(() => (tried.current = false));
    }
  }, [locked, signedIn, covered, failed, unlock]);
  if (!signedIn || (!locked && !covered)) return null;
  return (
    <View className="absolute inset-0 z-50 items-center justify-center gap-6 bg-background px-8">
      <BrandLogo size={72} />
      {locked && !covered ? (
        <>
          <View className="items-center gap-2">
            <Icon as={Lock} size={20} className="text-muted-foreground" />
            <Text className="text-lg font-semibold">Totalio is locked</Text>
            <Text className="text-center text-sm text-muted-foreground">Unlock to see your money data.</Text>
          </View>
          <Button icon={Fingerprint} size="lg" onPress={() => void unlock()} className="w-full">
            Unlock
          </Button>
          <Button variant="ghost" onPress={() => void signOut()}>
            Sign out instead
          </Button>
        </>
      ) : null}
    </View>
  );
}
