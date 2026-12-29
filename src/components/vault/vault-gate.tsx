"use client";

import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, Check, Copy, Download, Eye, EyeOff, KeyRound, Loader2, Lock, LockOpen, RotateCcw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Checkbox, Field, Input } from "@/components/ui/primitives";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/overlays";
import { EncryptionShield } from "@/components/billing/billing";
import { useUser } from "@/components/auth/user-context";
import { errorMessage } from "@/lib/api-client";
import { MIN_PASSPHRASE, isRecoveryKeyShape, unlockWithRecoveryKey, type NewVault } from "@/lib/vault/crypto";
import { changePassphrase, commitVault, decryptAllData, encryptExistingData, fetchVaultStatus, lockNow, prepareVault, recover, replaceRecoveryKey, resetEncryption, unlock } from "@/lib/vault/client";
import { loadKey } from "@/lib/vault/key-store";
import { fetchBackup } from "@/hooks/use-data";
import { downloadDataFile } from "@/lib/data-file-io";
import { useVaultStore, vaultOn, type VaultStatusDto } from "@/stores/vault-store";
import { usePlan } from "@/components/billing/billing";
import { cn } from "@/lib/utils";
import { armWelcomeLoader } from "@/components/shared/welcome-loader";

/* Provider ------------------------------------------------------------- */

const InitialContext = createContext<VaultStatusDto>({ state: "off", meta: null, pending: 0, downgrade: false });

/** Loads the server's encryption status into the store and looks for a key saved on this device. */
export function VaultProvider({ userId, initial, children }: { userId: string; initial: VaultStatusDto; children: React.ReactNode }) {
  const done = useRef(false);
  // Before any query runs (queries start after mount), so they know whether to decrypt.
  if (!done.current && typeof window !== "undefined") {
    done.current = true;
    useVaultStore.getState().init(userId, initial);
  }
  useEffect(() => {
    const meta = initial.meta;
    if (initial.state !== "encrypted" || !meta) return;
    let alive = true;
    loadKey(userId, meta.id).then((key) => {
      if (!alive) return;
      if (key) useVaultStore.getState().setKey(key);
      useVaultStore.getState().setRestoring(false);
    });
    return () => {
      alive = false;
    };
  }, [userId, initial]);
  // Plan changed while the app is open (upgraded to Business, or moved to General): no reload needed.
  const tier = usePlan()?.tier;
  const seen = useRef(tier);
  useEffect(() => {
    if (seen.current === tier) return;
    seen.current = tier;
    fetchVaultStatus()
      .then((s) => {
        const now = useVaultStore.getState();
        if (s.state !== now.mode || s.downgrade !== now.downgrade) now.setStatus(s);
      })
      .catch(() => {});
  }, [tier]);
  return <InitialContext.Provider value={initial}>{children}</InitialContext.Provider>;
}

const noop = () => () => {};
const useHydrated = () => useSyncExternalStore(noop, () => true, () => false);

/** Data can be shown and changed (not locked, not waiting for setup or the first encryption). */
export function useVaultReady() {
  const initial = useContext(InitialContext);
  const hydrated = useHydrated();
  const s = useVaultStore();
  if (!hydrated) return initial.state === "off";
  return s.mode === "off" || (s.mode === "encrypted" && !!s.key && s.pending === 0 && !s.downgrade);
}

/** True when this account's data is end-to-end encrypted. */
export function useEncrypted() {
  const initial = useContext(InitialContext);
  const hydrated = useHydrated();
  const mode = useVaultStore((s) => s.mode);
  return hydrated ? mode === "encrypted" : initial.state === "encrypted";
}

/* Gate ------------------------------------------------------------------ */

export function VaultGate({ children }: { children: React.ReactNode }) {
  const initial = useContext(InitialContext);
  const hydrated = useHydrated();
  const { mode, key, pending, restoring, downgrade } = useVaultStore();
  const user = useUser();

  if (!hydrated) return initial.state === "off" ? <>{children}</> : <Busy label="Opening your encrypted data…" />;
  if (mode === "off") return <>{children}</>;
  if (mode === "setup") return user.viaAdmin ? <AdminCannot setup /> : <SetupFlow />;
  if (restoring) return <Busy label="Opening your encrypted data…" />;
  if (!key) return user.viaAdmin ? <AdminCannot downgrade={downgrade} /> : <UnlockScreen downgrade={downgrade} />;
  if (downgrade) return user.viaAdmin ? <AdminCannot downgrade /> : <DecryptingScreen />;
  if (pending > 0) return <EncryptingScreen />;
  return <>{children}</>;
}

/**
 * The animated logo while the vault opens. The SVG has a 32-unit margin around
 * its 512 tile, so 40.5px shows the tile at 36px: the header logo's size (h-9).
 */
function Busy({ label }: { label: string }) {
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-background text-sm text-muted-foreground" role="status">
      {/* eslint-disable-next-line @next/next/no-img-element -- a static animated SVG; <img> keeps its own CSS animation */}
      <img src="/brand/loader.svg" width={576} height={576} alt="" aria-hidden draggable={false} className="h-[40.5px] w-[40.5px] select-none" />
      {label}
    </div>
  );
}

function Panel({ title, description, children, className }: { title: string; description: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("mx-auto w-full max-w-lg py-4 sm:py-10", className)}>
      <div className="text-center">
        <EncryptionShield className="mx-auto" />
        <h1 className="mt-5 text-balance text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
        <div className="mx-auto mt-2 max-w-md text-balance text-sm text-muted-foreground">{description}</div>
      </div>
      <Card className="mt-7">
        <CardContent className="space-y-5 p-5 sm:p-6">{children}</CardContent>
      </Card>
    </div>
  );
}

function AdminCannot({ setup, downgrade }: { setup?: boolean; downgrade?: boolean }) {
  return (
    <Panel
      title="End-to-end encrypted"
      description={
        setup
          ? "This Totalio Business account hasn't turned on encryption yet. Only the account owner can set it up, because only they should know the passphrase."
          : downgrade
            ? "This account is on the General plan now. Its data becomes readable again the next time the owner signs in and enters their passphrase, since only they hold the key."
          : "This account's data is encrypted on the owner's device. It can't be opened from the admin area: only the owner's passphrase or recovery key unlocks it."
      }
    >
      <p className="text-center text-sm text-muted-foreground">Use &ldquo;Back to admin&rdquo; above to return.</p>
    </Panel>
  );
}

/* Passphrase fields ------------------------------------------------------ */

function strength(p: string): { score: 0 | 1 | 2 | 3; label: string } {
  if (p.length < MIN_PASSPHRASE) return { score: 0, label: `At least ${MIN_PASSPHRASE} characters` };
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(p)).length;
  const words = p.trim().split(/\s+/).length;
  if (p.length >= 20 || (p.length >= 14 && kinds >= 3) || words >= 4) return { score: 3, label: "Strong" };
  if (p.length >= 12 || kinds >= 3) return { score: 2, label: "Good" };
  return { score: 1, label: "Okay, longer is safer" };
}

function SecretInput({ id, value, onChange, placeholder, autoFocus, autoComplete = "new-password" }: { id: string; value: string; onChange: (v: string) => void; placeholder?: string; autoFocus?: boolean; autoComplete?: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input
        id={id}
        type={show ? "text" : "password"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoFocus={autoFocus}
        autoComplete={autoComplete}
        spellCheck={false}
        className="pr-11"
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground hover:text-foreground"
        aria-label={show ? "Hide" : "Show"}
      >
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

function NewPassphrase({ value, confirm, onValue, onConfirm, autoFocus }: { value: string; confirm: string; onValue: (v: string) => void; onConfirm: (v: string) => void; autoFocus?: boolean }) {
  const s = strength(value);
  return (
    <>
      <Field label="Encryption passphrase" htmlFor="vault-pass" hint="Different from your sign-in password. A short sentence is easy to remember and hard to guess.">
        <SecretInput id="vault-pass" value={value} onChange={onValue} autoFocus={autoFocus} placeholder="e.g. my shop opens at nine every day" />
        {value && (
          <div className="mt-1 flex items-center gap-2" aria-live="polite">
            <div className="flex flex-1 gap-1" aria-hidden>
              {[1, 2, 3].map((i) => (
                <span
                  key={i}
                  className={cn("h-1 flex-1 rounded-full bg-muted", s.score >= i && (s.score === 1 ? "bg-warning" : s.score === 2 ? "bg-primary" : "bg-success"))}
                />
              ))}
            </div>
            <span className="text-xs text-muted-foreground">{s.label}</span>
          </div>
        )}
      </Field>
      <Field label="Type it again" htmlFor="vault-pass2" error={confirm && confirm !== value ? "The two don't match" : undefined}>
        <SecretInput id="vault-pass2" value={confirm} onChange={onConfirm} />
      </Field>
    </>
  );
}

const passOk = (p: string, c: string) => p.length >= MIN_PASSPHRASE && p === c;

/* Recovery key ------------------------------------------------------------ */

function downloadText(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function RecoveryKeyBox({ recoveryKey, email }: { recoveryKey: string; email: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(recoveryKey).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  const save = () =>
    downloadText(
      "totalio-recovery-key.txt",
      [
        "Totalio Business: encryption recovery key",
        "",
        `Account: ${email}`,
        `Recovery key: ${recoveryKey}`,
        `Made on: ${new Date().toLocaleString("en-GB")}`,
        "",
        "Your encryption passphrase is required every time you sign in, and on each new device.",
        "Use this key if you forget that passphrase (Unlock screen > Forgot your passphrase?).",
        "Keep it somewhere safe and private. Anyone with this key and your sign-in can read your data.",
        "Totalio can't recover it for you.",
      ].join("\r\n"),
    );
  return (
    <div className="rounded-xl border border-primary/30 bg-primary/5 p-4">
      <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-primary">
        <KeyRound className="h-3.5 w-3.5" /> Your recovery key
      </p>
      <p className="mt-2 select-all break-all font-mono text-[15px] font-semibold leading-7 tracking-wider sm:text-base" data-testid="recovery-key">
        {recoveryKey}
      </p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <Button type="button" variant="outline" onClick={copy}>
          {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy"}
        </Button>
        <Button type="button" variant="outline" onClick={save}>
          <Download /> Download as file
        </Button>
      </div>
    </div>
  );
}

/* Setup -------------------------------------------------------------------- */

/*
 * Setup in progress, kept on this device for up to an hour: phones often reload
 * the page when you switch to another app to save the recovery key, and the
 * keys made in step 1 would otherwise be lost. Nothing is encrypted with them
 * until "Turn on encryption", and the copy is removed then (or on Back).
 */
const SETUP_KEY = (userId: string) => `totalio:vault-setup:${userId}`;
const SETUP_TTL = 60 * 60 * 1000;
type SavedSetup = { meta: NewVault["meta"]; recoveryKey: string; saved: boolean; at: number };

function readSetup(userId: string): SavedSetup | null {
  try {
    const s = JSON.parse(localStorage.getItem(SETUP_KEY(userId)) ?? "null") as SavedSetup | null;
    if (s && Date.now() - s.at < SETUP_TTL && s.meta && s.recoveryKey) return s;
    localStorage.removeItem(SETUP_KEY(userId));
  } catch {}
  return null;
}
function writeSetup(userId: string, v: NewVault | null, saved = false, at = Date.now()) {
  try {
    if (!v) localStorage.removeItem(SETUP_KEY(userId));
    else localStorage.setItem(SETUP_KEY(userId), JSON.stringify({ meta: v.meta, recoveryKey: v.recoveryKey, saved, at } satisfies SavedSetup));
  } catch {}
}

function SetupFlow() {
  const user = useUser();
  const qc = useQueryClient();
  const [pass, setPass] = useState("");
  const [confirm, setConfirm] = useState("");
  const [vault, setVaultState] = useState<NewVault | null>(null);
  const [saved, setSavedState] = useState(false);
  const [busy, setBusy] = useState(false);
  const [restoring, setRestoring] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const setVault = (v: NewVault | null) => {
    setVaultState(v);
    setSavedState(false);
    writeSetup(user.id, v);
  };
  const setSaved = (s: boolean) => {
    setSavedState(s);
    if (vault) writeSetup(user.id, vault, s, readSetup(user.id)?.at);
  };

  // Back from another app: reopen the recovery-key step with the same keys.
  useEffect(() => {
    const s = readSetup(user.id);
    if (!s) {
      setRestoring(false);
      return;
    }
    let alive = true;
    unlockWithRecoveryKey(s.meta, s.recoveryKey)
      .then((raw) => {
        if (!alive) return;
        setVaultState({ meta: s.meta, recoveryKey: s.recoveryKey, raw });
        setSavedState(s.saved);
      })
      .catch(() => writeSetup(user.id, null))
      .finally(() => alive && setRestoring(false));
    return () => {
      alive = false;
    };
  }, [user.id]);

  const make = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passOk(pass, confirm)) return;
    setBusy(true);
    setError(null);
    try {
      setVault(await prepareVault(pass));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const turnOn = async () => {
    if (!vault) return;
    setBusy(true);
    setError(null);
    try {
      await commitVault(vault); // the gate moves on to encrypting existing data
      writeSetup(user.id, null);
      qc.invalidateQueries();
      setPass("");
      setConfirm("");
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  if (restoring) return <Busy label="Getting things ready…" />;

  if (vault) {
    return (
      <Panel
        title="Save your recovery key"
        description="Your passphrase is required every time you sign in. If you ever forget it, this key is the only other way into your data. Totalio can't reset either of them for you."
      >
        <RecoveryKeyBox recoveryKey={vault.recoveryKey} email={user.email} />
        <div className="flex items-start gap-2.5">
          <Checkbox id="saved-key" checked={saved} onCheckedChange={(v) => setSaved(v === true)} className="mt-0.5" />
          <label htmlFor="saved-key" className="text-sm leading-5">
            I&apos;ve saved my recovery key somewhere safe (a password manager, or printed and kept away from this device).
          </label>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <Button type="button" variant="ghost" onClick={() => setVault(null)} disabled={busy} className="sm:flex-1">
            Back
          </Button>
          <Button type="button" onClick={turnOn} disabled={!saved} loading={busy} className="sm:flex-[2]">
            {!busy && <Lock />} Turn on encryption
          </Button>
        </div>
      </Panel>
    );
  }

  return (
    <Panel
      title="Protect your business data"
      description={
        <>
          Totalio Business encrypts your data on this device before it&apos;s saved. <strong className="text-foreground">Nobody else can read it, not even Totalio.</strong>
        </>
      }
    >
      <ul className="grid gap-2 text-sm">
        {[
          "Names, amounts, notes and money sources are encrypted",
          "Your data stays exactly as it is: nothing is lost",
          "You'll need this passphrase every time you sign in, and on each new device",
        ].map((t) => (
          <li key={t} className="flex gap-2.5">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            {t}
          </li>
        ))}
      </ul>
      <form onSubmit={make} className="space-y-4">
        <NewPassphrase value={pass} confirm={confirm} onValue={setPass} onConfirm={setConfirm} autoFocus />
        <p className="flex gap-2 rounded-lg bg-warning/10 p-3 text-xs leading-5 text-muted-foreground">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          <span>
            <strong className="font-semibold text-foreground">Remember this passphrase: it&apos;s required every time you sign in.</strong> Because only you hold the
            keys, a forgotten passphrase <strong className="font-semibold text-foreground">and</strong> lost recovery key can&apos;t be undone by anyone. You&apos;ll
            get a recovery key next.
          </span>
        </p>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <Button type="submit" className="w-full" disabled={!passOk(pass, confirm)} loading={busy}>
          {busy ? "Creating your keys…" : "Continue"}
        </Button>
      </form>
    </Panel>
  );
}

/* First encryption ---------------------------------------------------------- */

function EncryptingScreen() {
  const qc = useQueryClient();
  const [progress, setProgress] = useState<{ done: number; total: number }>({ done: 0, total: 0 });
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setError(null);
    encryptExistingData((done, total) => alive && setProgress({ done, total }))
      .then(() => {
        qc.invalidateQueries();
        toast.success("Your data is now end-to-end encrypted");
      })
      .catch((e) => alive && setError(errorMessage(e)));
    return () => {
      alive = false;
    };
  }, [attempt, qc]);

  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
  return (
    <Panel title="Encrypting your data" description="Each entry is encrypted on this device and checked before it replaces the readable copy. Keep this page open.">
      <div>
        <div className="h-2.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${Math.max(3, pct)}%` }} />
        </div>
        <p className="mt-2 text-center text-sm text-muted-foreground">
          {progress.total ? `${progress.done.toLocaleString()} of ${progress.total.toLocaleString()} items` : "Getting ready…"}
        </p>
      </div>
      {error ? (
        <div className="space-y-3">
          <p className="text-sm text-destructive">{error}</p>
          <p className="text-xs text-muted-foreground">Nothing is lost: entries not encrypted yet stay readable to you and are picked up when you retry.</p>
          <Button className="w-full" onClick={() => setAttempt((a) => a + 1)}>
            <RotateCcw /> Try again
          </Button>
        </div>
      ) : (
        <p className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Working…
        </p>
      )}
    </Panel>
  );
}

/* Back to plain text (moved to the General plan) ---------------------------- */

function DecryptingScreen() {
  const qc = useQueryClient();
  const [progress, setProgress] = useState<{ done: number; total: number }>({ done: 0, total: 0 });
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setError(null);
    decryptAllData((done, total) => alive && setProgress({ done, total }))
      .then(() => {
        qc.invalidateQueries();
        toast.success("Encryption is off: your data is back to normal");
      })
      .catch((e) => alive && setError(errorMessage(e)));
    return () => {
      alive = false;
    };
  }, [attempt, qc]);

  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
  return (
    <Panel title="Turning off encryption" description="Your account is on the General plan now. Each entry is decrypted on this device and saved in normal form. Keep this page open.">
      <div>
        <div className="h-2.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${Math.max(3, pct)}%` }} />
        </div>
        <p className="mt-2 text-center text-sm text-muted-foreground">
          {progress.total ? `${progress.done.toLocaleString()} of ${progress.total.toLocaleString()} items` : "Getting ready…"}
        </p>
      </div>
      {error ? (
        <div className="space-y-3">
          <p className="text-sm text-destructive">{error}</p>
          <p className="text-xs text-muted-foreground">Nothing is lost: entries not done yet stay encrypted and are picked up when you retry.</p>
          <Button className="w-full" onClick={() => setAttempt((a) => a + 1)}>
            <RotateCcw /> Try again
          </Button>
        </div>
      ) : (
        <p className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Working…
        </p>
      )}
    </Panel>
  );
}

/* Unlock ------------------------------------------------------------------- */

function UnlockScreen({ downgrade }: { downgrade?: boolean }) {
  const meta = useVaultStore((s) => s.meta)!;
  const [view, setView] = useState<"pass" | "recover" | "reset">("pass");
  return (
    <Panel
      title={view === "recover" ? "Use your recovery key" : view === "reset" ? "Start again" : downgrade ? "Unlock your data one last time" : "Unlock your data"}
      description={
        view === "recover"
          ? "Enter the recovery key you saved, then choose a new passphrase."
          : view === "reset"
            ? "Only if both your passphrase and recovery key are lost."
            : downgrade
              ? "Your account is on the General plan now, which doesn't use end-to-end encryption. Enter your passphrase once and your data is turned back into normal form on this device. Nothing is lost."
              : "Your Totalio Business data is end-to-end encrypted. Enter your encryption passphrase to open it on this device."
      }
    >
      {view === "pass" && <UnlockForm meta={meta} onRecover={() => setView("recover")} />}
      {view === "recover" && <RecoverForm meta={meta} onBack={() => setView("pass")} onReset={() => setView("reset")} />}
      {view === "reset" && <ResetForm onBack={() => setView("recover")} />}
    </Panel>
  );
}

function UnlockForm({ meta, onRecover, onDone }: { meta: NonNullable<VaultStatusDto["meta"]>; onRecover?: () => void; onDone?: () => void }) {
  const [pass, setPass] = useState("");
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await unlock(meta, pass, remember);
      armWelcomeLoader();
      onDone?.();
    } catch (err) {
      setError((err as Error).message === "WRONG_SECRET" ? "That passphrase isn't right. Check caps lock and try again." : errorMessage(err));
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Encryption passphrase" htmlFor="unlock-pass" error={error ?? undefined}>
        <SecretInput id="unlock-pass" value={pass} onChange={setPass} autoFocus autoComplete="current-password" placeholder="Enter your encryption passphrase" />
      </Field>
      <div className="flex items-start gap-2.5">
        <Checkbox id="remember" checked={remember} onCheckedChange={(v) => setRemember(v === true)} className="mt-0.5" />
        <label htmlFor="remember" className="text-sm leading-5">
          Keep it unlocked on this device until I sign out
          <span className="block text-xs text-muted-foreground">Untick on a shared or public computer.</span>
        </label>
      </div>
      <Button type="submit" className="w-full" disabled={!pass} loading={busy}>
        {!busy && <LockOpen />} {busy ? "Unlocking…" : "Unlock"}
      </Button>
      {onRecover && (
        <button type="button" onClick={onRecover} className="block w-full text-center text-sm font-medium text-primary hover:underline">
          Forgot your passphrase?
        </button>
      )}
    </form>
  );
}

function RecoverForm({ meta, onBack, onReset }: { meta: NonNullable<VaultStatusDto["meta"]>; onBack: () => void; onReset: () => void }) {
  const [code, setCode] = useState("");
  const [pass, setPass] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shapeOk = isRecoveryKeyShape(code);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await recover(meta, code, pass);
      armWelcomeLoader();
      toast.success("New passphrase saved. Your data is unlocked.");
    } catch (err) {
      setError((err as Error).message === "WRONG_SECRET" ? "That recovery key doesn't match this account." : errorMessage(err));
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Recovery key" htmlFor="rec-key" error={error ?? undefined} hint="32 letters and numbers; dashes and spaces don't matter.">
        <Input id="rec-key" value={code} onChange={(e) => setCode(e.target.value)} autoFocus autoComplete="off" spellCheck={false} className="font-mono uppercase" />
      </Field>
      <NewPassphrase value={pass} confirm={confirm} onValue={setPass} onConfirm={setConfirm} />
      <Button type="submit" className="w-full" disabled={!shapeOk || !passOk(pass, confirm)} loading={busy}>
        Unlock and save new passphrase
      </Button>
      <div className="flex flex-wrap justify-between gap-2 text-sm">
        <button type="button" onClick={onBack} className="font-medium text-primary hover:underline">
          Back to passphrase
        </button>
        <button type="button" onClick={onReset} className="text-muted-foreground hover:text-destructive hover:underline">
          Lost the recovery key too?
        </button>
      </div>
    </form>
  );
}

function ResetForm({ onBack }: { onBack: () => void }) {
  const qc = useQueryClient();
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await resetEncryption();
      qc.clear();
      toast.success("Encryption was reset. Set up a new passphrase to continue.");
    } catch (err) {
      toast.error(errorMessage(err));
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="flex gap-3 rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
        <p>
          Without the passphrase or the recovery key, nobody can read this data, including Totalio. Starting again{" "}
          <strong>permanently deletes all your encrypted data</strong> (ledgers, entries, money and borrow/lend entries) so you can set up a new passphrase. Your
          account and plan stay.
        </p>
      </div>
      <Field label={<>Type <span className="font-mono font-semibold">DELETE</span> to confirm</>} htmlFor="reset-confirm">
        <Input id="reset-confirm" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
      </Field>
      <div className="flex flex-col-reverse gap-2 sm:flex-row">
        <Button type="button" variant="ghost" onClick={onBack} className="sm:flex-1">
          Back
        </Button>
        <Button type="submit" variant="destructive" disabled={typed !== "DELETE"} loading={busy} className="sm:flex-[2]">
          Delete data and start again
        </Button>
      </div>
    </form>
  );
}

/* Settings card ------------------------------------------------------------- */

export function EncryptionSettings() {
  const encrypted = useEncrypted();
  const meta = useVaultStore((s) => s.meta);
  const user = useUser();
  const [dialog, setDialog] = useState<"pass" | "recovery" | null>(null);
  if (!encrypted || !meta) return null;
  return (
    <Card id="encryption" className="scroll-mt-24 overflow-hidden border-primary/30">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-primary" /> End-to-end encryption
        </CardTitle>
        <CardDescription>
          On since {new Date(meta.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}. Your data is encrypted on this
          device; Totalio only ever stores the encrypted copy.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex gap-3 rounded-xl border bg-primary/5 p-4 text-sm">
          <EncryptionShield className="h-11 w-11 rounded-xl [&>svg:first-child]:h-5 [&>svg:first-child]:w-5 [&>svg:last-child]:bottom-0.5 [&>svg:last-child]:right-0.5 [&>svg:last-child]:h-3 [&>svg:last-child]:w-3" />
          <p className="min-w-0 text-xs leading-5 text-muted-foreground">
            <span className="block text-sm font-semibold text-foreground">Only you can read it</span>
            Names, amounts, notes and money sources are encrypted with AES-256. Exports and imports happen on this device.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => setDialog("pass")} disabled={user.viaAdmin}>
            <KeyRound /> Change passphrase
          </Button>
          <Button variant="outline" size="sm" onClick={() => setDialog("recovery")} disabled={user.viaAdmin}>
            <RotateCcw /> New recovery key
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              await lockNow();
              toast.success("Locked. Enter your passphrase to open your data again.");
            }}
          >
            <Lock /> Lock now
          </Button>
        </div>
      </CardContent>
      <ChangePassphraseDialog open={dialog === "pass"} onOpenChange={(o) => setDialog(o ? "pass" : null)} />
      <NewRecoveryKeyDialog open={dialog === "recovery"} onOpenChange={(o) => setDialog(o ? "recovery" : null)} />
    </Card>
  );
}

function ChangePassphraseDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const meta = useVaultStore((s) => s.meta)!;
  const [current, setCurrent] = useState("");
  const [pass, setPass] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = (o: boolean) => {
    if (!o) {
      setCurrent("");
      setPass("");
      setConfirm("");
      setError(null);
    }
    onOpenChange(o);
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await changePassphrase(meta, current, pass);
      toast.success("Passphrase changed. Use the new one from now on.");
      close(false);
    } catch (err) {
      setError((err as Error).message === "WRONG_SECRET" ? "Your current passphrase isn't right." : errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>Change encryption passphrase</DialogTitle>
            <DialogDescription>Your data isn&apos;t re-encrypted; only the lock on your key changes. Your recovery key keeps working.</DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-4">
            <Field label="Current passphrase" htmlFor="cur-pass" error={error ?? undefined}>
              <SecretInput id="cur-pass" value={current} onChange={setCurrent} autoFocus autoComplete="current-password" />
            </Field>
            <NewPassphrase value={pass} confirm={confirm} onValue={setPass} onConfirm={setConfirm} />
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => close(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!current || !passOk(pass, confirm)} loading={busy}>
              Change passphrase
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function NewRecoveryKeyDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const meta = useVaultStore((s) => s.meta)!;
  const user = useUser();
  const [pass, setPass] = useState("");
  const [key, setKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = (o: boolean) => {
    if (!o) {
      setPass("");
      setKey(null);
      setError(null);
    }
    onOpenChange(o);
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setKey(await replaceRecoveryKey(meta, pass));
      setPass("");
    } catch (err) {
      setError((err as Error).message === "WRONG_SECRET" ? "That passphrase isn't right." : errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New recovery key</DialogTitle>
          <DialogDescription>
            {key ? "Save it now: it won't be shown again. Your old recovery key no longer works." : "Makes a new recovery key and stops the old one from working."}
          </DialogDescription>
        </DialogHeader>
        {key ? (
          <>
            <DialogBody>
              <RecoveryKeyBox recoveryKey={key} email={user.email} />
            </DialogBody>
            <DialogFooter>
              <Button onClick={() => close(false)}>I&apos;ve saved it</Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={submit}>
            <DialogBody>
              <Field label="Encryption passphrase" htmlFor="rk-pass" error={error ?? undefined}>
                <SecretInput id="rk-pass" value={pass} onChange={setPass} autoFocus autoComplete="current-password" placeholder="Enter your encryption passphrase" />
              </Field>
            </DialogBody>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => close(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!pass} loading={busy}>
                Make new key
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* Download (payment screen) -------------------------------------------------- */

/** "Download my data": encrypted accounts decrypt on this device first (unlocking if needed). */
export function DownloadMyDataButton({ className }: { className?: string }) {
  const meta = useVaultStore((s) => s.meta);
  const [busy, setBusy] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      await downloadDataFile("json", await fetchBackup());
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const click = () => {
    if (vaultOn() && !useVaultStore.getState().key) setUnlocking(true);
    else void run();
  };
  return (
    <>
      <Button variant="ghost" size="sm" className={className} onClick={click} loading={busy}>
        {!busy && <Download />} Download my data
      </Button>
      {meta && (
        <Dialog open={unlocking} onOpenChange={setUnlocking}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Unlock to download</DialogTitle>
              <DialogDescription>Your data is end-to-end encrypted. It&apos;s decrypted on this device to make the file.</DialogDescription>
            </DialogHeader>
            <DialogBody>
              <UnlockForm
                meta={meta}
                onDone={() => {
                  setUnlocking(false);
                  void run();
                }}
              />
            </DialogBody>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

/* Header mark ---------------------------------------------------------------- */

/** Small shield in the header of encrypted accounts. */
export function VaultHeaderMark() {
  const encrypted = useEncrypted();
  if (!encrypted) return null;
  return (
    <span
      className="hidden items-center gap-1 rounded-full border border-primary/25 bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary sm:inline-flex"
      title="End-to-end encrypted: only you can read your data"
    >
      <ShieldCheck className="h-3.5 w-3.5" /> Encrypted
    </span>
  );
}
