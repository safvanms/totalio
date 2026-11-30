"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, Info, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/primitives";
import { api, errorMessage } from "@/lib/api-client";
import { loginSchema, signupSchema, type LoginInput, type SignupInput } from "@/lib/validation";
import { cn } from "@/lib/utils";

export function PasswordInput({
  id,
  invalid,
  revealed,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean; /** show or hide the text from outside (e.g. after generating one) */ revealed?: boolean }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (revealed !== undefined) setShow(revealed);
  }, [revealed]);
  return (
    <div className="relative">
      <Input id={id} type={show ? "text" : "password"} className="pr-11" aria-invalid={invalid} {...props} />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-8 sm:w-8"
        aria-label={show ? "Hide password" : "Show password"}
      >
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

export type SocialProvider = "google" | "apple";

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="h-[18px] w-[18px]" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2c-2 1.5-4.5 2.4-7.2 2.4-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

function AppleMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="currentColor" aria-hidden>
      <path d="M16.37 12.6c-.02-2.36 1.93-3.5 2.02-3.55-1.1-1.61-2.82-1.83-3.43-1.85-1.46-.15-2.85.86-3.59.86-.74 0-1.88-.84-3.09-.82-1.59.02-3.06.93-3.88 2.35-1.65 2.87-.42 7.12 1.19 9.45.79 1.14 1.73 2.42 2.96 2.37 1.19-.05 1.64-.77 3.07-.77 1.43 0 1.84.77 3.09.75 1.28-.02 2.09-1.16 2.87-2.3.9-1.32 1.27-2.6 1.29-2.67-.03-.01-2.48-.95-2.5-3.77zM14.02 5.67c.65-.79 1.09-1.89.97-2.98-.94.04-2.08.63-2.75 1.41-.6.7-1.13 1.82-.99 2.89 1.05.08 2.12-.53 2.77-1.32z" />
    </svg>
  );
}

export function SocialIcon({ provider }: { provider: SocialProvider }) {
  return provider === "google" ? <GoogleMark /> : <AppleMark />;
}

/** "Continue with Google / Apple" (full-page navigation to the provider). */
export function SocialButtons({ providers, next }: { providers: SocialProvider[]; next?: string }) {
  const [going, setGoing] = useState<SocialProvider | null>(null);
  if (!providers.length) return null;
  const href = (p: SocialProvider) => `/api/auth/oauth/${p}${next ? `?next=${encodeURIComponent(next)}` : ""}`;
  return (
    <div className="mt-6 space-y-2.5">
      {providers.includes("google") && (
        <Button asChild variant="outline" size="lg" className="w-full bg-card font-medium" aria-disabled={!!going}>
          <a href={href("google")} onClick={() => setGoing("google")}>
            {going === "google" ? <Loader2 className="animate-spin" /> : <GoogleMark />} Continue with Google
          </a>
        </Button>
      )}
      {providers.includes("apple") && (
        <Button
          asChild
          size="lg"
          className="w-full bg-black font-medium text-white shadow-sm hover:bg-black/85 hover:shadow-none dark:bg-white dark:text-black dark:hover:bg-white/90"
          aria-disabled={!!going}
        >
          <a href={href("apple")} onClick={() => setGoing("apple")}>
            {going === "apple" ? <Loader2 className="animate-spin" /> : <AppleMark />} Continue with Apple
          </a>
        </Button>
      )}
      <div className="flex items-center gap-3 pt-2 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        or with email
        <span className="h-px flex-1 bg-border" />
      </div>
    </div>
  );
}

function FormError({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
      {message}
    </p>
  );
}

/** Full navigation (not router.push) so every cached query starts fresh for this account. */
const enterApp = () => window.location.assign("/dashboard");

/**
 * Busy state for auth forms: true while the API call runs AND after it
 * succeeds until the browser has left the page, so the button never looks
 * idle (and can't be clicked again) while the dashboard is loading.
 */
function useAuthSubmit() {
  const [redirecting, setRedirecting] = useState(false);
  return {
    redirecting,
    succeed: () => {
      setRedirecting(true);
      enterApp();
    },
  };
}

export function LoginForm({ notice, error, providers = [] }: { notice?: string | null; error?: string | null; providers?: SocialProvider[] }) {
  const form = useForm<LoginInput>({ resolver: zodResolver(loginSchema), defaultValues: { email: "", password: "" } });
  const err = form.formState.errors;
  const { redirecting, succeed } = useAuthSubmit();
  const busy = form.formState.isSubmitting || redirecting;
  const onSubmit = form.handleSubmit(async (v) => {
    try {
      await api("/api/auth/login", { method: "POST", json: v });
      succeed();
    } catch (e) {
      form.setError("root", { message: errorMessage(e) });
    }
  });
  return (
    <div className="animate-fade-in">
      <h1 className="text-2xl font-semibold tracking-tight">Welcome back</h1>
      <p className="mt-1.5 text-sm text-muted-foreground">Sign in to see your expenses.</p>
      {notice && (
        <p className="mt-5 flex gap-2 rounded-lg border bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
          <Info className="mt-0.5 h-4 w-4 shrink-0" /> {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-5 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
      <SocialButtons providers={providers} />
      <form onSubmit={onSubmit} noValidate className={providers.length ? "mt-4" : "mt-6"} aria-busy={busy}>
        <fieldset disabled={busy} className="space-y-4">
          <Field label="Email" htmlFor="email" error={err.email?.message}>
            <Input id="email" type="email" autoComplete="email" autoFocus inputMode="email" aria-invalid={!!err.email} {...form.register("email")} />
          </Field>
          <Field label="Password" htmlFor="password" error={err.password?.message}>
            <PasswordInput id="password" autoComplete="current-password" invalid={!!err.password} {...form.register("password")} />
          </Field>
          <FormError message={err.root?.message} />
          <Button type="submit" size="lg" className="w-full" loading={busy}>
            {redirecting ? "Opening your dashboard…" : busy ? "Signing in…" : "Sign in"}
          </Button>
        </fieldset>
      </form>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        New to Totalio?{" "}
        <Link href="/signup" className="font-medium text-primary underline-offset-4 hover:underline">
          Create an account
        </Link>
      </p>
    </div>
  );
}

function strength(p: string): { score: 0 | 1 | 2 | 3; label: string } {
  if (!p) return { score: 0, label: "" };
  let s = 0;
  if (p.length >= 8) s++;
  if (p.length >= 12) s++;
  if (/[A-Za-z]/.test(p) && /\d/.test(p) && /[^A-Za-z0-9]/.test(p)) s++;
  const score = Math.min(3, s) as 0 | 1 | 2 | 3;
  return { score, label: ["Too short", "Okay", "Good", "Strong"][score] };
}

export function SignupForm({ allowed, providers = [] }: { allowed: boolean; providers?: SocialProvider[] }) {
  const form = useForm<SignupInput>({ resolver: zodResolver(signupSchema), defaultValues: { name: "", email: "", password: "" } });
  const err = form.formState.errors;
  const pw = form.watch("password");
  const st = strength(pw);
  const { redirecting, succeed } = useAuthSubmit();
  const busy = form.formState.isSubmitting || redirecting;
  const onSubmit = form.handleSubmit(async (v) => {
    try {
      await api("/api/auth/signup", { method: "POST", json: v });
      succeed();
    } catch (e) {
      const msg = errorMessage(e);
      if (/email/i.test(msg)) form.setError("email", { message: msg });
      else form.setError("root", { message: msg });
    }
  });

  if (!allowed) {
    return (
      <div className="animate-fade-in">
        <h1 className="text-2xl font-semibold tracking-tight">Sign-ups are closed</h1>
        <p className="mt-2 text-sm text-muted-foreground">This Totalio site isn&apos;t accepting new accounts right now.</p>
        <Button asChild variant="outline" className="mt-6 w-full">
          <Link href="/login">Back to sign in</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="animate-fade-in">
      <h1 className="text-2xl font-semibold tracking-tight">Create your account</h1>
      <p className="mt-1.5 text-sm text-muted-foreground">Your expenses stay private to your account.</p>
      <SocialButtons providers={providers} />
      <form onSubmit={onSubmit} noValidate className={providers.length ? "mt-4" : "mt-6"} aria-busy={busy}>
        <fieldset disabled={busy} className="space-y-4">
        <Field label="Name" htmlFor="name" error={err.name?.message}>
          <Input id="name" autoComplete="name" autoFocus maxLength={60} aria-invalid={!!err.name} {...form.register("name")} />
        </Field>
        <Field label="Email" htmlFor="email" error={err.email?.message}>
          <Input id="email" type="email" autoComplete="email" inputMode="email" aria-invalid={!!err.email} {...form.register("email")} />
        </Field>
        <Field
          label="Password"
          htmlFor="password"
          error={err.password?.message}
          hint={!err.password ? "At least 8 characters, with a letter and a number." : undefined}
        >
          <PasswordInput id="password" autoComplete="new-password" invalid={!!err.password} {...form.register("password")} />
          {pw && (
            <div className="flex items-center gap-2" aria-live="polite">
              <div className="flex flex-1 gap-1">
                {[1, 2, 3].map((i) => (
                  <span
                    key={i}
                    className={cn(
                      "h-1 flex-1 rounded-full bg-muted transition-colors",
                      st.score >= i && (st.score === 1 ? "bg-warning" : st.score === 2 ? "bg-primary" : "bg-success"),
                    )}
                  />
                ))}
              </div>
              <span className="w-16 text-right text-xs text-muted-foreground">{st.label}</span>
            </div>
          )}
        </Field>
        <FormError message={err.root?.message} />
        <Button type="submit" size="lg" className="w-full" loading={busy}>
          {redirecting ? "Opening your dashboard…" : busy ? "Creating account…" : "Create account"}
        </Button>
        </fieldset>
      </form>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-primary underline-offset-4 hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
