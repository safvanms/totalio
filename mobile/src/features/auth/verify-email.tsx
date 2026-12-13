import * as React from "react";
import { Pressable, TextInput, View } from "react-native";
import { Redirect, router, useLocalSearchParams } from "expo-router";
import { LogOut, MailCheck, RotateCw } from "lucide-react-native";
import { api, errorMessage } from "~/lib/api";
import { Button, Icon, Input, Text, toast } from "~/components/ui";
import { useAuth } from "~/stores/auth-store";
import { AuthShell } from "./auth-shell";

/**
 * "Enter the 6-digit code we emailed you" (the website's VerifyEmailForm). Two cases:
 * `pending` — a sign-up the code will create (signed out); otherwise a signed-in
 * account whose email isn't confirmed yet.
 */
function VerifyEmail({ email, pending }: { email: string; pending: boolean }) {
  const signInWithToken = useAuth((s) => s.signInWithToken);
  const refresh = useAuth((s) => s.refresh);
  const signOut = useAuth((s) => s.signOut);
  const [code, setCode] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [sending, setSending] = React.useState(false);
  const [retryIn, setRetryIn] = React.useState(pending ? 60 : 0);
  const [done, setDone] = React.useState(false);
  const input = React.useRef<React.ComponentRef<typeof TextInput>>(null);
  const started = React.useRef(false);

  React.useEffect(() => {
    if (retryIn <= 0) return;
    const t = setTimeout(() => setRetryIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [retryIn]);

  const resend = async (auto = false) => {
    setSending(true);
    setError(null);
    try {
      const r = await api<{ sent: boolean; retryIn: number }>("/api/auth/verify-email/resend", { method: "POST", json: pending ? { email } : { auto } });
      setRetryIn(r.retryIn);
      if (r.sent && !auto) toast.success(`A new code is on its way to ${email}`);
    } catch (e) {
      const details = (e as { details?: { retryIn?: number } }).details;
      if (details?.retryIn) setRetryIn(details.retryIn);
      if (!auto || !details?.retryIn) setError(errorMessage(e));
    } finally {
      setSending(false);
    }
  };

  React.useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (!pending) void resend(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async (value = code) => {
    if (!/^\d{6}$/.test(value)) return setError("Enter the 6-digit code from the email.");
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ token?: string }>("/api/auth/verify-email", { method: "POST", json: pending ? { email, code: value } : { code: value } });
      setDone(true);
      if (r.token) await signInWithToken(r.token);
      else await refresh();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
      setDone(false);
    }
  };

  const leave = async () => {
    if (pending) router.replace("/signup");
    else await signOut();
  };

  return (
    <AuthShell>
      <View className="items-center">
        <View className="h-12 w-12 items-center justify-center rounded-2xl bg-primary/10">
          <Icon as={MailCheck} size={24} className="text-primary" />
        </View>
        <Text accessibilityRole="header" className="mt-4 text-2xl font-semibold tracking-tight">
          Check your email
        </Text>
        <Text className="mt-2 text-center text-sm text-muted-foreground">
          We sent a 6-digit code to <Text className="text-sm font-medium text-foreground">{email}</Text>. Enter it below to confirm your email and open Totalio.
        </Text>
      </View>

      <View className="mt-6 gap-3">
        <Input
          ref={input}
          accessibilityLabel="Verification code"
          autoFocus
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          maxLength={6}
          placeholder="••••••"
          value={code}
          invalid={!!error}
          onChangeText={(t) => {
            const v = t.replace(/\D/g, "").slice(0, 6);
            setCode(v);
            setError(null);
            if (v.length === 6) void submit(v); // paste / autofill submits straight away
          }}
          className="h-14 text-center font-mono text-2xl tracking-[0.5em]"
        />
        {error ? (
          <View accessibilityRole="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2">
            <Text className="text-sm text-destructive">{error}</Text>
          </View>
        ) : null}
        <Button size="lg" className="w-full" loading={busy || done} disabled={code.length !== 6} onPress={() => submit()}>
          {done ? "Opening your dashboard…" : "Verify email"}
        </Button>
      </View>

      <View className="mt-6 items-center gap-3">
        <View className="flex-row flex-wrap items-center justify-center">
          <Text className="text-sm text-muted-foreground">Didn't get it? Check spam, or </Text>
          {retryIn > 0 ? (
            <Text className="text-sm text-muted-foreground">send a new code in {retryIn}s</Text>
          ) : (
            <Pressable onPress={() => resend(false)} disabled={sending} hitSlop={8} className="flex-row items-center gap-1">
              {sending ? <Icon as={RotateCw} size={14} className="text-primary" /> : null}
              <Text className="text-sm font-medium text-primary">send a new code</Text>
            </Pressable>
          )}
          <Text className="text-sm text-muted-foreground">.</Text>
        </View>
        <Pressable onPress={leave} hitSlop={8} className="flex-row items-center gap-1.5">
          <Icon as={LogOut} size={14} className="text-muted-foreground" />
          <Text className="text-xs text-muted-foreground">{pending ? "Wrong email? Go back and sign up again" : "Wrong email? Sign out and sign up again"}</Text>
        </Pressable>
      </View>
    </AuthShell>
  );
}

/** Signed in, email not confirmed yet (status "verify"). */
export function VerifyEmailScreen() {
  const email = useAuth((s) => s.user?.email ?? "");
  return <VerifyEmail email={email} pending={false} />;
}

/** A sign-up waiting for its code (signed out until the code creates the account). */
export function ConfirmEmailScreen() {
  const { email } = useLocalSearchParams<{ email?: string }>();
  if (typeof email !== "string" || !email) return <Redirect href="/signup" />;
  return <VerifyEmail email={email} pending />;
}
