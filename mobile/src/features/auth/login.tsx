import * as React from "react";
import { Pressable, TextInput, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Info } from "lucide-react-native";
import { loginSchema } from "@/lib/validation";
import { api, errorMessage } from "~/lib/api";
import { Button, Field, Icon, Input, Text } from "~/components/ui";
import { useZodForm } from "~/hooks/use-form";
import { useMobileConfig } from "~/hooks/use-config";
import { useAuth } from "~/stores/auth-store";
import { AUTH_BUTTON, AUTH_INPUT, AuthShell, AuthSwitch, AuthTitle, FormError } from "./auth-shell";
import { PasswordInput } from "./password-input";
import { SocialButtons } from "./social";

const NOTICES: Record<string, string> = {
  expired: "Your session ended. Please sign in again.",
  signedout: "You've been signed out.",
  deleted: "Your account and all of its data have been deleted.",
  reset: "Your password was changed. Sign in with the new one.",
};

export function LoginScreen() {
  const { reason } = useLocalSearchParams<{ reason?: string }>();
  const config = useMobileConfig();
  const signInWithToken = useAuth((s) => s.signInWithToken);
  const form = useZodForm(loginSchema, { email: "", password: "" });
  const [opening, setOpening] = React.useState(false);
  const [socialError, setSocialError] = React.useState<string | null>(null);
  const password = React.useRef<React.ComponentRef<typeof TextInput>>(null);
  const busy = form.submitting || opening;
  const notice = reason ? NOTICES[reason] : null;

  const onSubmit = form.handleSubmit(async (v) => {
    try {
      const r = await api<{ token?: string }>("/api/auth/login", { method: "POST", json: v, quiet401: true });
      if (!r.token) throw new Error("We couldn't sign you in. Please try again.");
      setOpening(true);
      await signInWithToken(r.token);
    } catch (e) {
      setOpening(false);
      form.setError("root", errorMessage(e));
    }
  });

  return (
    <AuthShell>
      <AuthTitle>Welcome back</AuthTitle>
      {notice ? (
        <View className="mt-5 flex-row gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2">
          <Icon as={Info} size={16} className="mt-0.5 text-muted-foreground" />
          <Text className="flex-1 text-sm text-muted-foreground">{notice}</Text>
        </View>
      ) : null}
      {socialError ? (
        <View accessibilityRole="alert" className="mt-5 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2">
          <Text className="text-sm text-destructive">{socialError}</Text>
        </View>
      ) : null}
      <View className="mt-7 gap-4">
        <Field label="Email" error={form.errors.email}>
          <Input
            {...form.field("email")}
            className={AUTH_INPUT}
            placeholder="you@example.com"
            editable={!busy}
            autoComplete="email"
            textContentType="username"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="next"
            onSubmitEditing={() => password.current?.focus()}
          />
        </Field>
        <Field label="Password" error={form.errors.password}>
          <PasswordInput
            ref={password}
            {...form.field("password")}
            className={AUTH_INPUT}
            placeholder="Enter your password"
            editable={!busy}
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={onSubmit}
          />
        </Field>
        {config.data?.canReset ? (
          <View className="-mt-2 flex-row justify-end">
            <Pressable hitSlop={8} onPress={() => router.push({ pathname: "/forgot-password", params: form.values.email ? { email: form.values.email } : {} })}>
              <Text className="text-sm font-medium text-primary">Forgot password?</Text>
            </Pressable>
          </View>
        ) : null}
        <FormError message={form.errors.root} />
        <Button size="lg" className={`w-full ${AUTH_BUTTON}`} textClassName="text-base font-semibold" loading={busy} onPress={onSubmit}>
          {opening ? "Opening your dashboard…" : busy ? "Signing in…" : "Sign in"}
        </Button>
      </View>
      <SocialButtons providers={config.data?.providers ?? []} onError={setSocialError} disabled={busy} />
      <AuthSwitch prompt="New to Totalio?" action="Create an account" onPress={() => router.replace("/signup")} />
    </AuthShell>
  );
}
