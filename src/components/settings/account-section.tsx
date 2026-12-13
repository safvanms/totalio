"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { AlertTriangle, Check, KeyRound, Link2, LogOut, MonitorSmartphone, Pencil, Trash2, Unlink, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Field, Input } from "@/components/ui/primitives";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/overlays";
import { PasswordInput, SocialIcon, type SocialProvider } from "@/components/auth/auth-forms";
import { initials, useUser } from "@/components/auth/user-context";
import { signOut } from "@/components/layout/user-menu";
import { api, errorMessage } from "@/lib/api-client";
import { nameSchema, newPasswordSchema } from "@/lib/validation";

interface SignInMethods {
  hasPassword: boolean;
  linked: { provider: SocialProvider; email: string | null; createdAt: string }[];
  available: SocialProvider[];
}

function useSignInMethods() {
  return useQuery({ queryKey: ["signin-methods"], queryFn: () => api<SignInMethods>("/api/auth/methods") });
}

const PROVIDER_LABEL: Record<SocialProvider, string> = { google: "Google", apple: "Apple" };

/** Apple "Hide My Email" address. */
const isRelay = (email?: string | null) => !!email && email.endsWith("@privaterelay.appleid.com");

const LINK_ERRORS: Record<string, string> = {
  oauth_linked_elsewhere: "That account is already connected to a different Totalio account.",
  oauth_cancelled: "Connecting was cancelled.",
  oauth_expired: "That link expired. Please try again.",
  oauth_unavailable: "That sign-in option isn't set up on this site.",
  oauth_not_here: "You can't connect sign-in methods here.",
};

function Row({ icon: Icon, title, description, children }: { icon: React.ComponentType<{ className?: string }>; title: string; description: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-4 py-5 first:pt-0 last:pb-0 md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] md:gap-8">
      <div className="flex gap-3">
        <Icon className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
        <div>
          <p className="text-sm font-medium">{title}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
        </div>
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** Shown only after "Edit" is pressed. The email is already shown in the header and can't be changed, so only the name is here. */
function ProfileForm({ onDone }: { onDone: () => void }) {
  const user = useUser();
  const router = useRouter();
  const form = useForm<{ name: string }>({ resolver: zodResolver(z.object({ name: nameSchema })), defaultValues: { name: user.name } });
  const onSubmit = form.handleSubmit(async (v) => {
    try {
      await api("/api/auth/account", { method: "PATCH", json: { action: "name", name: v.name } });
      toast.success("Name updated");
      form.reset(v);
      router.refresh();
      onDone();
    } catch (e) {
      form.setError("name", { message: errorMessage(e) });
    }
  });
  return (
    // Name field with Cancel / Save on the same line (stacked on phones).
    <form onSubmit={onSubmit} noValidate className="grid gap-3 animate-fade-in sm:grid-cols-[minmax(0,28rem)_1fr] sm:items-start">
      <Field label="Name" htmlFor="acc-name" error={form.formState.errors.name?.message}>
        <Input id="acc-name" maxLength={60} autoComplete="name" autoFocus aria-invalid={!!form.formState.errors.name} {...form.register("name")} />
      </Field>
      <div className="flex justify-end gap-2 sm:pt-[19px]">
        <Button type="button" variant="ghost" size="sm" className="sm:h-10" disabled={form.formState.isSubmitting} onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" size="sm" className="sm:h-10" disabled={!form.formState.isDirty} loading={form.formState.isSubmitting}>
          Save name
        </Button>
      </div>
    </form>
  );
}

const pwFormSchema = (needsCurrent: boolean) =>
  z
    .object({
      currentPassword: needsCurrent ? z.string().min(1, "Enter your current password") : z.string(),
      newPassword: newPasswordSchema,
      confirm: z.string(),
    })
    .refine((v) => v.newPassword === v.confirm, { path: ["confirm"], message: "Passwords don't match" });
type PwForm = { currentPassword: string; newPassword: string; confirm: string };

function PasswordForm({ hasPassword }: { hasPassword: boolean }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const form = useForm<PwForm>({ resolver: zodResolver(pwFormSchema(hasPassword)), defaultValues: { currentPassword: "", newPassword: "", confirm: "" } });
  const err = form.formState.errors;
  const onSubmit = form.handleSubmit(async (v) => {
    try {
      await api("/api/auth/account", { method: "PATCH", json: { action: "password", currentPassword: v.currentPassword, newPassword: v.newPassword } });
      toast.success(hasPassword ? "Password changed. Other devices have been signed out." : "Password set. You can now also sign in with your email.");
      form.reset();
      setOpen(false);
      qc.invalidateQueries({ queryKey: ["signin-methods"] });
    } catch (e) {
      const msg = errorMessage(e);
      if (/current/i.test(msg)) form.setError("currentPassword", { message: msg });
      else form.setError("root", { message: msg });
    }
  });
  if (!open) {
    return (
      <Button variant="outline" size="sm" onClick={() => setOpen(true)} aria-expanded={false} aria-controls="password-form">
        <KeyRound /> {hasPassword ? "Reset password" : "Set a password"}
      </Button>
    );
  }
  return (
    <form id="password-form" onSubmit={onSubmit} noValidate className="grid gap-4 animate-fade-in sm:grid-cols-2">
      {hasPassword && (
        <Field label="Current password" htmlFor="pw-current" error={err.currentPassword?.message} className="sm:col-span-2 sm:max-w-[calc(50%-0.5rem)]">
          <PasswordInput id="pw-current" autoComplete="current-password" autoFocus invalid={!!err.currentPassword} {...form.register("currentPassword")} />
        </Field>
      )}
      <Field label="New password" htmlFor="pw-new" error={err.newPassword?.message} hint={!err.newPassword ? "At least 8 characters, with a letter and a number." : undefined}>
        <PasswordInput id="pw-new" autoComplete="new-password" invalid={!!err.newPassword} {...form.register("newPassword")} />
      </Field>
      <Field label="Confirm new password" htmlFor="pw-confirm" error={err.confirm?.message}>
        <PasswordInput id="pw-confirm" autoComplete="new-password" invalid={!!err.confirm} {...form.register("confirm")} />
      </Field>
      {err.root && <p className="text-sm text-destructive sm:col-span-2">{err.root.message}</p>}
      <div className="flex justify-end gap-2 sm:col-span-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={form.formState.isSubmitting}
          onClick={() => {
            form.reset();
            setOpen(false);
          }}
        >
          Cancel
        </Button>
        <Button type="submit" size="sm" loading={form.formState.isSubmitting}>
          {hasPassword ? "Change password" : "Set password"}
        </Button>
      </div>
    </form>
  );
}

function DeleteAccount({ hasPassword }: { hasPassword: boolean }) {
  const user = useUser();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await api("/api/auth/account", { method: "DELETE", json: hasPassword ? { password } : { confirmEmail: password } });
      // Full page load: the session cookie is gone, so nothing cached from the app survives.
      window.location.assign("/goodbye");
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };
  return (
    <>
      <Button variant="destructive" size="sm" onClick={() => setOpen(true)}>
        <Trash2 /> Delete account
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
      >
        <DialogContent size="sm">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (password) confirm();
            }}
            className="flex min-h-0 flex-1 flex-col"
          >
            <DialogHeader>
              <DialogTitle>Delete your account?</DialogTitle>
              <DialogDescription>
                Your account, categories, formulas, expenses and settings will be permanently deleted. This can&apos;t be undone. Export your data first if you want a copy.
              </DialogDescription>
            </DialogHeader>
            <DialogBody className="pb-5">
              {hasPassword ? (
                <Field label="Enter your password to confirm" htmlFor="del-pw" error={error ?? undefined}>
                  <PasswordInput id="del-pw" autoComplete="current-password" autoFocus value={password} invalid={!!error} onChange={(e) => setPassword(e.target.value)} />
                </Field>
              ) : (
                <Field label={<>Type <span className="font-mono">{user.email}</span> to confirm</>} htmlFor="del-pw" error={error ?? undefined}>
                  <Input id="del-pw" autoComplete="off" autoCapitalize="none" spellCheck={false} autoFocus value={password} aria-invalid={!!error} onChange={(e) => setPassword(e.target.value)} />
                </Field>
              )}
            </DialogBody>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant="destructive"
                disabled={hasPassword ? !password : password.trim().toLowerCase() !== user.email}
                loading={busy}
              >
                Delete permanently
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** "Delete account" for the Danger zone at the bottom of Settings. */
export function DeleteAccountButton() {
  const { data: methods } = useSignInMethods();
  return <DeleteAccount hasPassword={methods?.hasPassword ?? true} />;
}

/** Google / Apple: connect, or disconnect (never the last way to sign in). */
function SignInMethodsRow({ methods }: { methods: SignInMethods }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState<SocialProvider | null>(null);
  const providers = (["google", "apple"] as SocialProvider[]).filter(
    (p) => methods.available.includes(p) || methods.linked.some((l) => l.provider === p),
  );
  if (!providers.length) return null;
  const canDisconnect = methods.hasPassword || methods.linked.length > 1;
  return (
    <Row icon={Link2} title="Sign-in methods" description="Sign in with Google or Apple as well as your email.">
      <ul className="divide-y rounded-xl border">
        {providers.map((p) => {
          const linked = methods.linked.find((l) => l.provider === p);
          return (
            <li key={p} className="flex items-center gap-3 p-3 sm:px-4">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border bg-card">
                <SocialIcon provider={p} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-sm font-medium">
                  {PROVIDER_LABEL[p]}
                  {linked && <Check className="h-3.5 w-3.5 text-success" aria-label="connected" />}
                </p>
                {/* Full address, wrapping on phones: Apple relay addresses are long and the start alone means nothing. */}
                <p className="break-all text-xs text-muted-foreground">{linked ? linked.email ?? "Connected" : "Not connected"}</p>
                {isRelay(linked?.email) && <p className="mt-0.5 text-[11px] text-muted-foreground/80">Hidden by Apple, forwards to your Apple ID email</p>}
              </div>
              {linked ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="shrink-0"
                  loading={busy === p}
                  disabled={!canDisconnect}
                  title={canDisconnect ? undefined : "Set a password first, so you can still sign in"}
                  onClick={async () => {
                    setBusy(p);
                    try {
                      const next = await api<SignInMethods>(`/api/auth/oauth/${p}`, { method: "DELETE" });
                      qc.setQueryData(["signin-methods"], next);
                      toast.success(`${PROVIDER_LABEL[p]} disconnected`);
                    } catch (e) {
                      toast.error(errorMessage(e));
                    } finally {
                      setBusy(null);
                    }
                  }}
                >
                  {busy !== p && <Unlink />} Disconnect
                </Button>
              ) : methods.available.includes(p) ? (
                <Button asChild variant="outline" size="sm" className="shrink-0">
                  <a href={`/api/auth/oauth/${p}?mode=link`}>Connect</a>
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>
      {!canDisconnect && (
        <p className="mt-2 text-xs text-muted-foreground">Set a password to be able to disconnect your only sign-in method.</p>
      )}
    </Row>
  );
}

export function AccountSection() {
  const user = useUser();
  const [busy, setBusy] = useState<null | "others" | "me">(null);
  const [editing, setEditing] = useState(false);
  const { data: methods } = useSignInMethods();
  const hasPassword = methods?.hasPassword ?? true;

  // Results of connecting Google/Apple come back as ?linked=… or ?oauth_error=…
  const search = useSearchParams();
  const router = useRouter();
  const shown = useRef<string | null>(null);
  useEffect(() => {
    const linked = search.get("linked");
    const failed = search.get("oauth_error");
    if (!linked && !failed) return;
    // Show each result once (effects can run twice in development).
    const key = `${linked}|${failed}`;
    if (shown.current === key) return;
    shown.current = key;
    if (linked === "google" || linked === "apple") toast.success(`${PROVIDER_LABEL[linked]} connected. You can now sign in with it.`);
    if (failed) toast.error(LINK_ERRORS[failed] ?? "We couldn't connect that account. Please try again.");
    router.replace("/settings?s=account", { scroll: false });
  }, [search, router]);
  return (
    <Card id="account" className="scroll-mt-24">
      {/* A line under the name and email keeps them apart from the rows below, whether or not Edit is open. */}
      <CardHeader className="border-b">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 text-sm font-semibold text-white">
            {initials(user.name, user.email)}
          </span>
          <div className="min-w-0">
            <CardTitle className="truncate">{user.name}</CardTitle>
            <CardDescription className="break-all">{user.email}</CardDescription>
          </div>
          {!editing && (
            <Button variant="outline" size="sm" className="ml-auto shrink-0" onClick={() => setEditing(true)} aria-expanded={false} aria-label="Edit your name">
              <Pencil /> <span className="hidden sm:inline">Edit</span>
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="divide-y pt-4 sm:pt-5">
        {editing && (
          <Row icon={UserRound} title="Profile" description="How your name appears in Totalio.">
            <ProfileForm onDone={() => setEditing(false)} />
          </Row>
        )}
        <Row
          icon={KeyRound}
          title="Password"
          description={hasPassword ? "Changing it signs out your other devices." : "You sign in with Google or Apple. Add a password to also sign in with your email."}
        >
          <PasswordForm hasPassword={hasPassword} />
        </Row>
        {methods && !user.isDemo && !user.viaAdmin && <SignInMethodsRow methods={methods} />}
        <Row icon={MonitorSmartphone} title="Sessions" description="Signed in on a shared or lost device?">
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              loading={busy === "others"}
              onClick={async () => {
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
              <MonitorSmartphone /> Sign out other devices
            </Button>
            <Button
              variant="outline"
              size="sm"
              loading={busy === "me"}
              onClick={async () => {
                setBusy("me");
                await signOut().catch((e) => {
                  toast.error(errorMessage(e));
                  setBusy(null);
                });
              }}
            >
              <LogOut /> Sign out
            </Button>
          </div>
        </Row>
      </CardContent>
    </Card>
  );
}
