import * as React from "react";
import { Pressable, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { LockOpen, ShieldCheck } from "lucide-react-native";
import { Button, Checkbox, Field, Input, Text, toast } from "~/components/ui";
import { errorMessage } from "~/lib/api";
import { API_URL } from "~/lib/config";
import { recover, unlock } from "~/lib/vault";
import { useAuth } from "~/stores/auth-store";
import { useWelcome } from "~/stores/welcome-store";
import { useVaultStore } from "@/stores/vault-store";
import { isRecoveryKeyShape, MIN_PASSPHRASE } from "@/lib/vault/crypto";
import { AUTH_BUTTON, AUTH_INPUT, AuthShell, AuthSubtitle, AuthTitle, FormError } from "~/features/auth/auth-shell";
import { PasswordInput, strength } from "~/features/auth/password-input";

/**
 * The website's Unlock screen (components/vault/vault-gate.tsx): the account's
 * encryption passphrase opens its data on this phone, with the same keys as the
 * website and every other device. Forgot it: the recovery key and a new passphrase.
 */
export function VaultUnlockScreen() {
  const meta = useVaultStore((s) => s.meta);
  const [view, setView] = React.useState<"pass" | "recover">("pass");
  if (!meta) return null;
  return (
    <AuthShell icon={ShieldCheck}>
      <AuthTitle>{view === "recover" ? "Use your recovery key" : "Unlock your data"}</AuthTitle>
      <AuthSubtitle className="mt-2 text-center">
        {view === "recover"
          ? "Enter the recovery key you saved, then choose a new passphrase."
          : "Your Totalio Business data is end-to-end encrypted. Enter your encryption passphrase to open it on this phone."}
      </AuthSubtitle>
      <View className="mt-6">{view === "pass" ? <UnlockForm onRecover={() => setView("recover")} /> : <RecoverForm onBack={() => setView("pass")} />}</View>
    </AuthShell>
  );
}

function UnlockForm({ onRecover }: { onRecover: () => void }) {
  const meta = useVaultStore((s) => s.meta)!;
  const signOut = useAuth((s) => s.signOut);
  const arm = useWelcome((s) => s.arm);
  const [pass, setPass] = React.useState("");
  const [remember, setRemember] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const submit = async () => {
    if (!pass || busy) return;
    setBusy(true);
    setError(null);
    try {
      await unlock(meta, pass, remember);
      arm();
    } catch (e) {
      setError((e as Error).message === "WRONG_SECRET" ? "That passphrase isn't right. Check caps lock and try again." : errorMessage(e));
      setBusy(false);
    }
  };

  return (
    <View className="gap-4">
      <Field label="Encryption passphrase" error={error ?? undefined}>
        <PasswordInput value={pass} onChangeText={setPass} className={AUTH_INPUT} placeholder="Enter your encryption passphrase" editable={!busy} autoFocus autoComplete="current-password" textContentType="password" returnKeyType="go" onSubmitEditing={() => void submit()} />
      </Field>
      <Checkbox
        checked={remember}
        onCheckedChange={setRemember}
        disabled={busy}
        label={
          <View className="flex-1">
            <Text className="text-sm">Keep it unlocked on this phone until I sign out</Text>
            <Text className="text-xs text-muted-foreground">Untick on a shared phone.</Text>
          </View>
        }
      />
      <Button size="lg" icon={busy ? undefined : LockOpen} className={`w-full ${AUTH_BUTTON}`} textClassName="text-base font-semibold" disabled={!pass} loading={busy} onPress={() => void submit()}>
        {busy ? "Unlocking…" : "Unlock"}
      </Button>
      <Pressable hitSlop={8} accessibilityRole="button" onPress={onRecover} disabled={busy} className="self-center py-1">
        <Text className="text-sm font-medium text-primary">Forgot your passphrase?</Text>
      </Pressable>
      <Pressable hitSlop={8} accessibilityRole="button" onPress={() => void signOut()} disabled={busy} className="self-center py-1">
        <Text className="text-sm text-muted-foreground">Sign out</Text>
      </Pressable>
    </View>
  );
}

function RecoverForm({ onBack }: { onBack: () => void }) {
  const meta = useVaultStore((s) => s.meta)!;
  const arm = useWelcome((s) => s.arm);
  const [code, setCode] = React.useState("");
  const [pass, setPass] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const s = strength(pass);
  const ok = isRecoveryKeyShape(code) && pass.length >= MIN_PASSPHRASE && pass === confirm;

  const submit = async () => {
    if (!ok || busy) return;
    setBusy(true);
    setError(null);
    try {
      await recover(meta, code, pass);
      arm();
      toast.success("New passphrase saved. Your data is unlocked.");
    } catch (e) {
      setError((e as Error).message === "WRONG_SECRET" ? "That recovery key doesn't match this account." : errorMessage(e));
      setBusy(false);
    }
  };

  return (
    <View className="gap-4">
      <Field label="Recovery key" hint="32 letters and numbers; dashes and spaces don't matter.">
        <Input value={code} onChangeText={setCode} editable={!busy} autoFocus autoCapitalize="characters" autoCorrect={false} autoComplete="off" className={`${AUTH_INPUT} font-mono`} placeholder="XXXX-XXXX-XXXX-XXXX-…" />
      </Field>
      <Field label="New encryption passphrase" hint={`At least ${MIN_PASSPHRASE} characters. A short sentence is easy to remember and hard to guess.`}>
        <PasswordInput value={pass} onChangeText={setPass} className={AUTH_INPUT} placeholder="Choose a new passphrase" editable={!busy} autoComplete="new-password" textContentType="newPassword" />
        {pass ? (
          <View className="mt-1.5 flex-row items-center gap-2">
            <View className="flex-1 flex-row gap-1">
              {[1, 2, 3].map((i) => (
                <View key={i} className={`h-1 flex-1 rounded-full ${s.score >= i ? (s.score === 1 ? "bg-amber-500" : s.score === 2 ? "bg-primary" : "bg-emerald-500") : "bg-muted"}`} />
              ))}
            </View>
            <Text className="text-xs text-muted-foreground">{s.label}</Text>
          </View>
        ) : null}
      </Field>
      <Field label="Type it again" error={confirm && confirm !== pass ? "The two don't match" : undefined}>
        <PasswordInput value={confirm} onChangeText={setConfirm} className={AUTH_INPUT} placeholder="Type it again" editable={!busy} autoComplete="new-password" textContentType="newPassword" returnKeyType="go" onSubmitEditing={() => void submit()} />
      </Field>
      <FormError message={error} />
      <Button size="lg" className={`w-full ${AUTH_BUTTON}`} textClassName="text-base font-semibold" disabled={!ok} loading={busy} onPress={() => void submit()}>
        Unlock and save new passphrase
      </Button>
      <View className="flex-row flex-wrap justify-between gap-2">
        <Pressable hitSlop={8} accessibilityRole="button" onPress={onBack} disabled={busy}>
          <Text className="text-sm font-medium text-primary">Back to passphrase</Text>
        </Pressable>
        <Pressable hitSlop={8} accessibilityRole="button" onPress={() => WebBrowser.openBrowserAsync(`${API_URL}/dashboard`).catch(() => {})} disabled={busy}>
          <Text className="text-sm text-muted-foreground">Lost the recovery key too?</Text>
        </Pressable>
      </View>
    </View>
  );
}
