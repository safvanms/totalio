import * as React from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { forgotPasswordSchema } from "@/lib/validation";
import { api, errorMessage } from "~/lib/api";
import { Button, Field, Input, Text } from "~/components/ui";
import { useZodForm } from "~/hooks/use-form";
import { AUTH_BUTTON, AUTH_INPUT, AuthShell, AuthSubtitle, AuthSwitch, AuthTitle, FormError } from "./auth-shell";

export function ForgotPasswordScreen() {
  const { email } = useLocalSearchParams<{ email?: string }>();
  const form = useZodForm(forgotPasswordSchema, { email: typeof email === "string" ? email : "" });
  const [sentTo, setSentTo] = React.useState<string | null>(null);

  const onSubmit = form.handleSubmit(async (v) => {
    try {
      await api("/api/auth/forgot", { method: "POST", json: v });
      setSentTo(v.email);
    } catch (e) {
      form.setError("root", errorMessage(e));
    }
  });

  if (sentTo) {
    return (
      <AuthShell>
        <AuthTitle>Check your email</AuthTitle>
        <Text className="mt-2 text-center text-sm text-muted-foreground">
          If an account exists for <Text className="text-sm font-medium text-foreground">{sentTo}</Text>, we've sent a link to reset its password. It expires in 1
          hour. Open it on this phone to choose a new password in the app.
        </Text>
        <Text className="mt-4 text-center text-xs text-muted-foreground">Can't find it? Check your spam folder, or try again in a few minutes.</Text>
        <View className="mt-6 flex-row justify-center gap-2">
          <Button variant="outline" onPress={() => setSentTo(null)}>
            Use another email
          </Button>
          <Button onPress={() => router.replace("/login")}>Back to sign in</Button>
        </View>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <AuthTitle>Forgot your password?</AuthTitle>
      <AuthSubtitle>Enter your account's email and we'll send you a reset link.</AuthSubtitle>
      <View className="mt-6 gap-4">
        <Field label="Email" error={form.errors.email}>
          <Input
            {...form.field("email")}
            className={AUTH_INPUT}
            placeholder="you@example.com"
            editable={!form.submitting}
            autoFocus
            autoComplete="email"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="send"
            onSubmitEditing={onSubmit}
          />
        </Field>
        <FormError message={form.errors.root} />
        <Button size="lg" className={`w-full ${AUTH_BUTTON}`} textClassName="text-base font-semibold" loading={form.submitting} onPress={onSubmit}>
          {form.submitting ? "Sending…" : "Send reset link"}
        </Button>
      </View>
      <AuthSwitch prompt="Remembered it?" action="Sign in" onPress={() => router.replace("/login")} />
    </AuthShell>
  );
}
