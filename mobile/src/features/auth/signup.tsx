import * as React from "react";
import { TextInput, View } from "react-native";
import { router } from "expo-router";
import { signupFormSchema } from "@/lib/validation";
import { api, errorMessage } from "~/lib/api";
import { Button, Field, Input, Text } from "~/components/ui";
import { useZodForm } from "~/hooks/use-form";
import { useMobileConfig } from "~/hooks/use-config";
import { useAuth } from "~/stores/auth-store";
import { cn } from "~/lib/utils";
import { AUTH_BUTTON, AUTH_INPUT, AuthShell, AuthSubtitle, AuthSwitch, AuthTitle, FormError } from "./auth-shell";
import { PasswordInput, strength } from "./password-input";
import { SocialButtons } from "./social";

export function SignupScreen() {
  const config = useMobileConfig();
  const signInWithToken = useAuth((s) => s.signInWithToken);
  const form = useZodForm(signupFormSchema, { name: "", email: "", password: "", confirm: "" });
  const [opening, setOpening] = React.useState(false);
  const [socialError, setSocialError] = React.useState<string | null>(null);
  const email = React.useRef<React.ComponentRef<typeof TextInput>>(null);
  const password = React.useRef<React.ComponentRef<typeof TextInput>>(null);
  const confirm = React.useRef<React.ComponentRef<typeof TextInput>>(null);
  const busy = form.submitting || opening;
  const st = strength(form.values.password);

  const onSubmit = form.handleSubmit(async ({ confirm: _confirm, ...v }) => {
    try {
      const r = await api<{ pending?: boolean; email?: string; token?: string }>("/api/auth/signup", { method: "POST", json: v });
      setOpening(true);
      // The account is created once the emailed code is entered.
      if (r.pending) router.replace({ pathname: "/confirm-email", params: { email: r.email ?? v.email } });
      else if (r.token) await signInWithToken(r.token);
      setOpening(false);
    } catch (e) {
      setOpening(false);
      const msg = errorMessage(e);
      form.setError(/email/i.test(msg) ? "email" : "root", msg);
    }
  });

  if (config.data && !config.data.signupsOpen) {
    return (
      <AuthShell>
        <AuthTitle className="text-2xl">Sign-ups are closed</AuthTitle>
        <AuthSubtitle className="mt-2">This Totalio site isn't accepting new accounts right now.</AuthSubtitle>
        <Button variant="outline" className="mt-6 w-full" onPress={() => router.replace("/login")}>
          Back to sign in
        </Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <AuthTitle>Create your account</AuthTitle>
      {socialError ? (
        <View accessibilityRole="alert" className="mt-5 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2">
          <Text className="text-sm text-destructive">{socialError}</Text>
        </View>
      ) : null}
      <View className="mt-7 gap-4">
        <Field label="Name" error={form.errors.name}>
          <Input {...form.field("name")} className={AUTH_INPUT} placeholder="Your full name" editable={!busy} maxLength={60} autoComplete="name" textContentType="name" returnKeyType="next" onSubmitEditing={() => email.current?.focus()} />
        </Field>
        <Field label="Email" error={form.errors.email}>
          <Input
            ref={email}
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
        <Field label="Password" error={form.errors.password} hint={!form.errors.password ? "At least 8 characters, with a letter and a number." : undefined}>
          <PasswordInput ref={password} {...form.field("password")} className={AUTH_INPUT} placeholder="Create a password" editable={!busy} autoComplete="new-password" textContentType="newPassword" returnKeyType="next" onSubmitEditing={() => confirm.current?.focus()} />
          {form.values.password ? (
            <View className="flex-row items-center gap-2" accessibilityLiveRegion="polite">
              <View className="flex-1 flex-row gap-1">
                {[1, 2, 3].map((i) => (
                  <View key={i} className={cn("h-1 flex-1 rounded-full bg-muted", st.score >= i && (st.score === 1 ? "bg-warning" : st.score === 2 ? "bg-primary" : "bg-success"))} />
                ))}
              </View>
              <Text className="w-16 text-right text-xs text-muted-foreground">{st.label}</Text>
            </View>
          ) : null}
        </Field>
        <Field label="Confirm password" error={form.errors.confirm}>
          <PasswordInput ref={confirm} {...form.field("confirm")} className={AUTH_INPUT} placeholder="Type it again" editable={!busy} autoComplete="new-password" textContentType="newPassword" returnKeyType="go" onSubmitEditing={onSubmit} />
        </Field>
        <FormError message={form.errors.root} />
        <Button size="lg" className={`mt-1 w-full ${AUTH_BUTTON}`} textClassName="text-base font-semibold" loading={busy} onPress={onSubmit}>
          {opening ? "Almost there…" : busy ? "Creating account…" : "Create account"}
        </Button>
      </View>
      <SocialButtons providers={config.data?.providers ?? []} onError={setSocialError} disabled={busy} />
      <AuthSwitch prompt="Already have an account?" action="Sign in" onPress={() => router.replace("/login")} />
    </AuthShell>
  );
}
