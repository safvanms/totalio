import * as React from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LinearGradient } from "expo-linear-gradient";
import { Check, KeyRound, Link2, LogOut, MonitorSmartphone, Pencil, Trash2, Unlink, UserRound, type LucideIcon } from "lucide-react-native";
import { z } from "zod";
import { nameSchema, newPasswordSchema } from "@/lib/validation";
import { Button, Card, CardContent, CardHeader, Dialog, Field, Icon, Input, Text, confirm, toast } from "~/components/ui";
import { useZodForm } from "~/hooks/use-form";
import { useMobileConfig } from "~/hooks/use-config";
import { api, errorMessage } from "~/lib/api";
import { GOOGLE_WEB_CLIENT_ID } from "~/lib/config";
import { useOutbox } from "~/lib/outbox";
import { cn } from "~/lib/utils";
import { initials, useAuth, useUser } from "~/stores/auth-store";
import { PasswordInput } from "~/features/auth/password-input";
import { appleAvailable, AppleMark, GoogleMark, nativeOAuth, SignInCancelled, type SocialProvider } from "~/features/auth/social";
import { useTheme } from "~/lib/theme";

/* The website's components/settings/account-section.tsx. */

interface SignInMethods {
  hasPassword: boolean;
  linked: { provider: SocialProvider; email: string | null; createdAt: string }[];
  available: SocialProvider[];
}

const METHODS_KEY = ["signin-methods"] as const;
function useSignInMethods() {
  return useQuery({ queryKey: METHODS_KEY, queryFn: () => api<SignInMethods>("/api/auth/methods") });
}

const PROVIDER_LABEL: Record<SocialProvider, string> = { google: "Google", apple: "Apple" };
const isRelay = (email?: string | null) => !!email && email.endsWith("@privaterelay.appleid.com");

export function Avatar({ size = 44 }: { size?: number }) {
  const user = useUser();
  return (
    <LinearGradient colors={["#6366f1", "#7c3aed"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: size, height: size, borderRadius: size / 2, alignItems: "center", justifyContent: "center" }}>
      <Text className="text-sm font-semibold text-white">{initials(user.name, user.email)}</Text>
    </LinearGradient>
  );
}

function Row({ icon, title, description, children, first }: { icon: LucideIcon; title: string; description: string; children: React.ReactNode; first?: boolean }) {
  return (
    <View className={cn("gap-4 py-5", first ? "pt-0" : "border-t border-border")}>
      <View className="flex-row gap-3">
        <Icon as={icon} size={20} className="mt-0.5 text-primary" />
        <View className="flex-1">
          <Text className="text-sm font-medium">{title}</Text>
          <Text className="mt-0.5 text-xs text-muted-foreground">{description}</Text>
        </View>
      </View>
      <View className="min-w-0">{children}</View>
    </View>
  );
}

/** Shown only after "Edit" is pressed: the name (the email can't be changed). */
function ProfileForm({ onDone }: { onDone: () => void }) {
  const user = useUser();
  const refresh = useAuth((s) => s.refresh);
  const form = useZodForm(z.object({ name: nameSchema }), { name: user.name });
  const onSubmit = form.handleSubmit(async (v) => {
    try {
      await api("/api/auth/account", { method: "PATCH", json: { action: "name", name: v.name } });
      await refresh().catch(() => null);
      toast.success("Name updated");
      onDone();
    } catch (e) {
      form.setError("name", errorMessage(e));
    }
  });
  return (
    <View className="gap-3">
      <Field label="Name" error={form.errors.name}>
        <Input {...form.field("name")} maxLength={60} autoComplete="name" autoFocus returnKeyType="done" onSubmitEditing={onSubmit} />
      </Field>
      <View className="flex-row justify-end gap-2">
        <Button variant="ghost" size="sm" disabled={form.submitting} onPress={onDone}>
          Cancel
        </Button>
        <Button size="sm" disabled={form.values.name === user.name} loading={form.submitting} onPress={onSubmit}>
          Save name
        </Button>
      </View>
    </View>
  );
}

const pwFormSchema = (needsCurrent: boolean) =>
  z
    .object({ currentPassword: needsCurrent ? z.string().min(1, "Enter your current password") : z.string(), newPassword: newPasswordSchema, confirm: z.string() })
    .refine((v) => v.newPassword === v.confirm, { path: ["confirm"], message: "Passwords don't match" });

function PasswordForm({ hasPassword }: { hasPassword: boolean }) {
  const qc = useQueryClient();
  const [open, setOpen] = React.useState(false);
  const schema = React.useMemo(() => pwFormSchema(hasPassword), [hasPassword]);
  const form = useZodForm(schema, { currentPassword: "", newPassword: "", confirm: "" });
  const close = () => {
    form.setValues({ currentPassword: "", newPassword: "", confirm: "" });
    form.setError("root", undefined);
    setOpen(false);
  };
  const onSubmit = form.handleSubmit(async (v) => {
    try {
      await api("/api/auth/account", { method: "PATCH", json: { action: "password", currentPassword: v.currentPassword, newPassword: v.newPassword } });
      toast.success(hasPassword ? "Password changed. Other devices have been signed out." : "Password set. You can now also sign in with your email.");
      close();
      void qc.invalidateQueries({ queryKey: METHODS_KEY });
    } catch (e) {
      const msg = errorMessage(e);
      form.setError(/current/i.test(msg) ? "currentPassword" : "root", msg);
    }
  });
  if (!open) {
    return (
      <Button variant="outline" size="sm" icon={KeyRound} className="self-start" onPress={() => setOpen(true)}>
        {hasPassword ? "Reset password" : "Set a password"}
      </Button>
    );
  }
  return (
    <View className="gap-4">
      {hasPassword && (
        <Field label="Current password" error={form.errors.currentPassword}>
          <PasswordInput {...form.field("currentPassword")} autoComplete="current-password" textContentType="password" autoFocus />
        </Field>
      )}
      <Field label="New password" error={form.errors.newPassword} hint={!form.errors.newPassword ? "At least 8 characters, with a letter and a number." : undefined}>
        <PasswordInput {...form.field("newPassword")} autoComplete="new-password" textContentType="newPassword" />
      </Field>
      <Field label="Confirm new password" error={form.errors.confirm}>
        <PasswordInput {...form.field("confirm")} autoComplete="new-password" textContentType="newPassword" returnKeyType="go" onSubmitEditing={onSubmit} />
      </Field>
      {form.errors.root ? <Text className="text-sm text-destructive">{form.errors.root}</Text> : null}
      <View className="flex-row justify-end gap-2">
        <Button variant="ghost" size="sm" disabled={form.submitting} onPress={close}>
          Cancel
        </Button>
        <Button size="sm" loading={form.submitting} onPress={onSubmit}>
          {hasPassword ? "Change password" : "Set password"}
        </Button>
      </View>
    </View>
  );
}

function DeleteAccount({ hasPassword }: { hasPassword: boolean }) {
  const user = useUser();
  const signOut = useAuth((s) => s.signOut);
  const [open, setOpen] = React.useState(false);
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const ready = hasPassword ? !!password : password.trim().toLowerCase() === user.email.toLowerCase();
  const run = async () => {
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      await api("/api/auth/account", { method: "DELETE", json: hasPassword ? { password } : { confirmEmail: password } });
      setOpen(false);
      // The session is gone on the server: forget everything on the phone too.
      await signOut({ local: true });
      router.replace({ pathname: "/login", params: { reason: "deleted" } });
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };
  return (
    <>
      <Button variant="destructive" size="sm" icon={Trash2} className="self-start" onPress={() => setOpen(true)}>
        Delete account
      </Button>
      <Dialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) {
            setPassword("");
            setError(null);
          }
        }}
        size="sm"
        title="Delete your account?"
        description="Your account, categories, formulas, expenses and settings will be permanently deleted. This can't be undone. Export your data first if you want a copy."
        footer={
          <>
            <Button variant="outline" onPress={() => setOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={!ready} loading={busy} onPress={run}>
              Delete permanently
            </Button>
          </>
        }
      >
        {hasPassword ? (
          <Field label="Enter your password to confirm" error={error ?? undefined}>
            <PasswordInput autoComplete="current-password" autoFocus value={password} invalid={!!error} onChangeText={setPassword} returnKeyType="go" onSubmitEditing={run} />
          </Field>
        ) : (
          <Field
            label={
              <Text className="text-[13px] font-medium">
                Type <Text className="font-mono text-[13px]">{user.email}</Text> to confirm
              </Text>
            }
            error={error ?? undefined}
          >
            <Input autoComplete="off" autoCapitalize="none" autoCorrect={false} spellCheck={false} autoFocus value={password} invalid={!!error} onChangeText={setPassword} />
          </Field>
        )}
      </Dialog>
    </>
  );
}

/** "Delete account" for the Danger zone. */
export function DeleteAccountButton() {
  const { data: methods } = useSignInMethods();
  return <DeleteAccount hasPassword={methods?.hasPassword ?? true} />;
}

function ProviderMark({ provider }: { provider: SocialProvider }) {
  const { dark } = useTheme();
  return provider === "google" ? <GoogleMark /> : <AppleMark color={dark ? "#fff" : "#000"} />;
}

/** Google / Apple: connect (with the phone's own sign-in sheet), or disconnect (never the last way to sign in). */
function SignInMethodsRow({ methods }: { methods: SignInMethods }) {
  const qc = useQueryClient();
  const config = useMobileConfig();
  const [busy, setBusy] = React.useState<SocialProvider | null>(null);
  const [apple, setApple] = React.useState(false);
  React.useEffect(() => {
    void appleAvailable().then(setApple);
  }, []);
  // Connectable here: on sale on the site, set up for the app, and supported by this phone.
  const canConnect = (p: SocialProvider) =>
    methods.available.includes(p) && (config.data?.providers ?? []).includes(p) && (p === "apple" ? apple : !!GOOGLE_WEB_CLIENT_ID);
  const providers = (["google", "apple"] as SocialProvider[]).filter((p) => methods.available.includes(p) || methods.linked.some((l) => l.provider === p));
  if (!providers.length) return null;
  const canDisconnect = methods.hasPassword || methods.linked.length > 1;

  const connect = async (p: SocialProvider) => {
    setBusy(p);
    try {
      const r = await nativeOAuth(p, "link");
      if (r.methods) qc.setQueryData(METHODS_KEY, r.methods as SignInMethods);
      else void qc.invalidateQueries({ queryKey: METHODS_KEY });
      toast.success(`${PROVIDER_LABEL[p]} connected. You can now sign in with it.`);
    } catch (e) {
      if (!(e instanceof SignInCancelled)) toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };
  const disconnect = async (p: SocialProvider) => {
    setBusy(p);
    try {
      const next = await api<SignInMethods>(`/api/auth/oauth/${p}`, { method: "DELETE" });
      qc.setQueryData(METHODS_KEY, next);
      toast.success(`${PROVIDER_LABEL[p]} disconnected`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Row icon={Link2} title="Sign-in methods" description="Sign in with Google or Apple as well as your email.">
      <View className="rounded-xl border border-border">
        {providers.map((p, i) => {
          const linked = methods.linked.find((l) => l.provider === p);
          return (
            <View key={p} className={cn("flex-row items-center gap-3 p-3", i > 0 && "border-t border-border")}>
              <View className="h-9 w-9 items-center justify-center rounded-lg border border-border bg-card">
                <ProviderMark provider={p} />
              </View>
              <View className="min-w-0 flex-1">
                <View className="flex-row items-center gap-1.5">
                  <Text className="text-sm font-medium">{PROVIDER_LABEL[p]}</Text>
                  {linked ? <Icon as={Check} size={14} className="text-success" /> : null}
                </View>
                <Text className="text-xs text-muted-foreground">{linked ? (linked.email ?? "Connected") : "Not connected"}</Text>
                {isRelay(linked?.email) ? <Text className="mt-0.5 text-[11px] text-muted-foreground/80">Hidden by Apple, forwards to your Apple ID email</Text> : null}
              </View>
              {linked ? (
                <Button variant="ghost" size="sm" loading={busy === p} disabled={!canDisconnect} icon={busy === p ? undefined : Unlink} onPress={() => disconnect(p)}>
                  Disconnect
                </Button>
              ) : canConnect(p) ? (
                <Button variant="outline" size="sm" loading={busy === p} onPress={() => connect(p)}>
                  Connect
                </Button>
              ) : null}
            </View>
          );
        })}
      </View>
      {!canDisconnect && <Text className="mt-2 text-xs text-muted-foreground">Set a password to be able to disconnect your only sign-in method.</Text>}
    </Row>
  );
}

export function AccountSection() {
  const user = useUser();
  const signOut = useAuth((s) => s.signOut);
  const [busy, setBusy] = React.useState<null | "others" | "me">(null);
  const [editing, setEditing] = React.useState(false);
  const { data: methods } = useSignInMethods();
  const hasPassword = methods?.hasPassword ?? true;
  return (
    <Card>
      <CardHeader className="flex-row items-center gap-3 border-b border-border">
        <Avatar />
        <View className="min-w-0 flex-1">
          <Text numberOfLines={1} className="text-[15px] font-semibold tracking-tight">
            {user.name}
          </Text>
          <Text className="text-[13px] text-muted-foreground">{user.email}</Text>
        </View>
        {!editing && (
          <Button variant="outline" size="sm" icon={Pencil} accessibilityLabel="Edit your name" onPress={() => setEditing(true)}>
            Edit
          </Button>
        )}
      </CardHeader>
      <CardContent className="pt-4">
        {editing && (
          <Row first icon={UserRound} title="Profile" description="How your name appears in Totalio.">
            <ProfileForm onDone={() => setEditing(false)} />
          </Row>
        )}
        <Row
          first={!editing}
          icon={KeyRound}
          title="Password"
          description={hasPassword ? "Changing it signs out your other devices." : "You sign in with Google or Apple. Add a password to also sign in with your email."}
        >
          <PasswordForm hasPassword={hasPassword} />
        </Row>
        {methods && !user.isDemo && !user.viaAdmin && <SignInMethodsRow methods={methods} />}
        <Row icon={MonitorSmartphone} title="Sessions" description="Signed in on a shared or lost device?">
          <View className="flex-row flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              icon={busy === "others" ? undefined : MonitorSmartphone}
              loading={busy === "others"}
              onPress={async () => {
                setBusy("others");
                try {
                  await api("/api/auth/account", { method: "PATCH", json: { action: "signout-others" } });
                  toast.success("Signed out of all other devices");
                } catch (e) {
                  toast.error(errorMessage(e));
                } finally {
                  setBusy(null);
                }
              }}
            >
              Sign out other devices
            </Button>
            <Button
              variant="outline"
              size="sm"
              icon={busy === "me" ? undefined : LogOut}
              loading={busy === "me"}
              onPress={async () => {
                const pending = useOutbox.getState().items.length;
                if (pending && !(await confirm({ title: "Sign out?", message: `${pending} change${pending === 1 ? " hasn't" : "s haven't"} synced yet and will be lost.`, confirmLabel: "Sign out", destructive: true })))
                  return;
                setBusy("me");
                await signOut().catch((e) => {
                  toast.error(errorMessage(e));
                  setBusy(null);
                });
              }}
            >
              Sign out
            </Button>
          </View>
        </Row>
      </CardContent>
    </Card>
  );
}
