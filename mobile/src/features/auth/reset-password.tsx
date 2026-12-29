import * as React from "react";
import { ActivityIndicator, TextInput, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { newPasswordSchema } from "@/lib/validation";
import { api, errorMessage } from "~/lib/api";
import { Button, Field, Text } from "~/components/ui";
import { useZodForm } from "~/hooks/use-form";
import { useAuth } from "~/stores/auth-store";
import { AUTH_BUTTON, AUTH_INPUT, AuthShell, AuthSubtitle, AuthTitle, FormError } from "./auth-shell";
import { PasswordInput } from "./password-input";

const resetFormSchema = z
  .object({ newPassword: newPasswordSchema, confirm: z.string() })
  .refine((v) => v.newPassword === v.confirm, { path: ["confirm"], message: "Passwords don't match" });

/** Opened from the reset email's link (universal / app link to /reset-password?token=…). */
export function ResetPasswordScreen() {
  const params = useLocalSearchParams<{ token?: string }>();
  const token = typeof params.token === "string" ? params.token : "";
  const check = useQuery({
    queryKey: ["reset-token", token],
    queryFn: () => api<{ valid: boolean; email?: string }>(`/api/auth/reset?token=${encodeURIComponent(token)}`),
    enabled: !!token,
    gcTime: 0,
    retry: 1,
  });
  const signInWithToken = useAuth((s) => s.signInWithToken);
  const form = useZodForm(resetFormSchema, { newPassword: "", confirm: "" });
  const [opening, setOpening] = React.useState(false);
  const confirm = React.useRef<React.ComponentRef<typeof TextInput>>(null);
  const busy = form.submitting || opening;

  const onSubmit = form.handleSubmit(async (v) => {
    try {
      const r = await api<{ token?: string }>("/api/auth/reset", { method: "POST", json: { token, newPassword: v.newPassword } });
      setOpening(true);
      if (r.token) await signInWithToken(r.token);
      else router.replace({ pathname: "/login", params: { reason: "reset" } });
    } catch (e) {
      setOpening(false);
      form.setError("root", errorMessage(e));
    }
  });

  if (token && check.isPending) {
    return (
      <AuthShell>
        <ActivityIndicator className="my-10" />
      </AuthShell>
    );
  }

  if (!token || !check.data?.valid) {
    return (
      <AuthShell>
        <AuthTitle>{check.isError ? "We couldn't check this link" : "This link has expired"}</AuthTitle>
        <AuthSubtitle className="mt-2">{check.isError ? errorMessage(check.error) : "Reset links work once and last 1 hour. Request a new one to continue."}</AuthSubtitle>
        <View className="mt-6 flex-row justify-center gap-2">
          <Button variant="outline" onPress={() => router.replace("/login")}>
            Sign in
          </Button>
          <Button onPress={() => router.replace("/forgot-password")}>Send a new link</Button>
        </View>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <AuthTitle>Choose a new password</AuthTitle>
      {check.data.email ? <AuthSubtitle>for {check.data.email}</AuthSubtitle> : null}
      <View className="mt-6 gap-4">
        <Field label="New password" error={form.errors.newPassword} hint={!form.errors.newPassword ? "At least 8 characters, with a letter and a number." : undefined}>
          <PasswordInput
            {...form.field("newPassword")}
            className={AUTH_INPUT}
            placeholder="Create a new password"
            editable={!busy}
            autoFocus
            autoComplete="new-password"
            textContentType="newPassword"
            returnKeyType="next"
            onSubmitEditing={() => confirm.current?.focus()}
          />
        </Field>
        <Field label="Confirm new password" error={form.errors.confirm}>
          <PasswordInput ref={confirm} {...form.field("confirm")} className={AUTH_INPUT} placeholder="Type it again" editable={!busy} autoComplete="new-password" textContentType="newPassword" returnKeyType="go" onSubmitEditing={onSubmit} />
        </Field>
        <FormError message={form.errors.root} />
        <Button size="lg" className={`w-full ${AUTH_BUTTON}`} textClassName="text-base font-semibold" loading={busy} onPress={onSubmit}>
          {opening ? "Opening your dashboard…" : busy ? "Saving…" : "Save new password"}
        </Button>
      </View>
      <Text className="mt-4 text-center text-xs text-muted-foreground">You'll be signed out on every other device.</Text>
    </AuthShell>
  );
}
