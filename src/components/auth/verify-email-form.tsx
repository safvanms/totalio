"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { LogOut, MailCheck, RotateCw } from "lucide-react";
import { armWelcomeLoader } from "@/components/shared/welcome-loader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/primitives";
import { api, errorMessage } from "@/lib/api-client";
import { queueSignUp } from "@/lib/tracking";

/**
 * "Enter the 6-digit code we emailed you". Sends the first code when the
 * page opens (unless one was just sent at sign-up), with a resend timer.
 */
export function VerifyEmailForm({ email, pending = false }: { email: string; /** Sign-up not created yet (the code creates the account) */ pending?: boolean }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  // A pending sign-up's code was just sent by the sign-up form.
  const [retryIn, setRetryIn] = useState(pending ? 60 : 0);
  const [done, setDone] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const started = useRef(false);

  // Countdown for "Send a new code".
  useEffect(() => {
    if (retryIn <= 0) return;
    const t = window.setTimeout(() => setRetryIn((s) => s - 1), 1000);
    return () => window.clearTimeout(t);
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
      // Show sending problems even for the automatic first send (a "please wait" on page open is expected, so not that one).
      if (!auto || !details?.retryIn) setError(errorMessage(e));
    } finally {
      setSending(false);
    }
  };

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (!pending) resend(true);
    input.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async (value = code) => {
    if (!/^\d{6}$/.test(value)) return setError("Enter the 6-digit code from the email.");
    setBusy(true);
    setError(null);
    try {
      await api("/api/auth/verify-email", { method: "POST", json: pending ? { email, code: value } : { code: value } });
      setDone(true);
      // A pending sign-up is created by this code (otherwise an existing account was just verified).
      if (pending) queueSignUp("email");
      armWelcomeLoader();
      window.location.assign("/dashboard");
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };

  const signOut = async () => {
    if (!pending) await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    window.location.assign("/signup");
  };

  return (
    <div className="space-y-6">
      <div className="text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <MailCheck className="h-6 w-6" />
        </span>
        <h1 className="mt-4 text-2xl font-semibold tracking-tight">Check your email</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          We sent a 6-digit code to <span className="break-all font-medium text-foreground">{email}</span>. Enter it below to confirm your email and open Totalio.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="space-y-3"
        noValidate
      >
        <label htmlFor="verify-code" className="sr-only">
          Verification code
        </label>
        <Input
          id="verify-code"
          ref={input}
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{6}"
          maxLength={6}
          placeholder="••••••"
          value={code}
          aria-invalid={!!error}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, "").slice(0, 6);
            setCode(v);
            setError(null);
            if (v.length === 6) submit(v); // paste / autofill submits straight away
          }}
          className="h-14 text-center font-mono text-2xl tracking-[0.5em]"
        />
        {error && (
          <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" className="w-full" size="lg" loading={busy || done} disabled={code.length !== 6}>
          {done ? "Opening your dashboard…" : "Verify email"}
        </Button>
      </form>

      <div className="space-y-3 text-center text-sm">
        <p className="text-muted-foreground">
          Didn&apos;t get it? Check spam, or{" "}
          {retryIn > 0 ? (
            <span>send a new code in {retryIn}s</span>
          ) : (
            <button type="button" onClick={() => resend(false)} disabled={sending} className="inline-flex items-center gap-1 font-medium text-primary hover:underline disabled:opacity-60">
              {sending && <RotateCw className="h-3.5 w-3.5 animate-spin" />} send a new code
            </button>
          )}
          .
        </p>
        <button type="button" onClick={signOut} className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground hover:underline">
          <LogOut className="h-3.5 w-3.5" /> {pending ? "Wrong email? Go back and sign up again" : "Wrong email? Sign out and sign up again"}
        </button>
      </div>
    </div>
  );
}
