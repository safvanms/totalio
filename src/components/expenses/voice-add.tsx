"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Mic, Square, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { todayKey } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { parseSpoken, type SpokenResult } from "@/lib/voice-parse";
import { useIsBusiness, useTerms } from "@/hooks/use-terms";

/* The browser's speech recognition (Chrome, Edge, Safari). Not in TypeScript's DOM types yet. */
interface SpeechAlternative {
  transcript: string;
}
interface SpeechResultEvent {
  resultIndex: number;
  results: ArrayLike<ArrayLike<SpeechAlternative> & { isFinal: boolean }>;
}
interface Recognizer {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: SpeechResultEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognizerClass = new () => Recognizer;

function recognizerClass(): RecognizerClass | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognizerClass; webkitSpeechRecognition?: RecognizerClass };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/**
 * The rules below read English. Pick the English accent model that fits: the browser's own
 * English, or Indian English for someone in India (it knows Indian accents, food names and "lakh").
 */
function speechLang(): string {
  if (typeof navigator === "undefined") return "en-US";
  const langs = navigator.languages?.length ? [...navigator.languages] : [navigator.language];
  const inIndia = /^Asia\/(Kolkata|Calcutta)$/.test(Intl.DateTimeFormat().resolvedOptions().timeZone ?? "");
  if (inIndia || langs.some((l) => /-in$/i.test(l))) return "en-IN";
  return langs.find((l) => l?.toLowerCase().startsWith("en")) ?? "en-US";
}

/** The alternative most likely to hold an amount: the top one, unless only another has digits. */
function bestAlternative(res: ArrayLike<SpeechAlternative>): string {
  let first = "";
  for (let k = 0; k < res.length; k++) {
    const t = res[k]?.transcript?.trim();
    if (!t) continue;
    if (/\d/.test(t)) return t;
    first ||= t;
  }
  return first;
}

/**
 * Everything heard so far by one recognizer. Chrome on Android repeats the whole phrase in
 * each new result ("dosa", "dosa 220", …); those repeats replace the earlier piece instead of adding to it.
 */
function readResults(results: SpeechResultEvent["results"]): { final: string; interim: string } {
  const finals: string[] = [];
  let interim = "";
  for (let i = 0; i < results.length; i++) {
    const res = results[i];
    const t = bestAlternative(res);
    if (!t) continue;
    if (!res.isFinal) {
      interim = `${interim} ${t}`;
      continue;
    }
    const last = finals[finals.length - 1]?.toLowerCase();
    if (last && t.toLowerCase().startsWith(last)) finals[finals.length - 1] = t;
    else if (!last || !last.endsWith(t.toLowerCase())) finals.push(t);
  }
  return { final: finals.join(" "), interim: interim.trim() };
}

const joinText = (...parts: string[]) => parts.join(" ").replace(/\s+/g, " ").trim();

const CONSENT_KEY = "totalio.voice-consent.v1";
/** Stop listening after this long without new words (and a little longer before the first word). */
const SILENCE_MS = 4000;
const FIRST_WORD_MS = 8000;
const MAX_MS = 60_000;

const ERRORS: Record<string, string> = {
  "not-allowed": "Microphone access is blocked. Allow the microphone for this site in your browser settings, then try again.",
  "service-not-allowed": "Your browser doesn't allow speech input here. Try Chrome, Edge or Safari.",
  "audio-capture": "No microphone was found. Check that one is connected.",
  network: "Voice input needs an internet connection. Check your connection and try again.",
  "no-speech": "We didn't hear anything. Tap Speak and say the expense.",
  "language-not-supported": "Voice input isn't available for your language in this browser.",
};

type Status =
  | { kind: "idle" }
  | { kind: "consent" }
  | { kind: "listening"; text: string }
  | { kind: "done"; text: string; notes: string[]; count: number; filed: string[] }
  | { kind: "error"; message: string };

export function VoiceAdd({
  onResult,
  categories,
  banks,
  className,
}: {
  /** Fill the form; returns notes for anything the user should check. */
  onResult: (result: SpokenResult, said: string) => string[];
  /** The user's category names, so a spoken one can be picked. */
  categories: string[];
  /** The user's bank names ("from SBI"). */
  banks: string[];
  className?: string;
}) {
  const isBusiness = useIsBusiness();
  const t = useTerms();
  const [supported, setSupported] = useState<boolean | null>(null);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const rec = useRef<Recognizer | null>(null);
  const finalText = useRef("");
  const timers = useRef<{ silence?: ReturnType<typeof setTimeout>; max?: ReturnType<typeof setTimeout> }>({});
  const cancelled = useRef(false);
  /** We asked the recognizer to stop (silence, time limit or the stop button). */
  const stopRequested = useRef(false);
  // Latest props, for the recognizer's callbacks.
  const latest = useRef({ onResult, categories, banks, t });
  latest.current = { onResult, categories, banks, t };

  useEffect(() => setSupported(!!recognizerClass()), []);
  useEffect(
    () => () => {
      cancelled.current = true;
      clearTimers();
      rec.current?.abort();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  function clearTimers() {
    clearTimeout(timers.current.silence);
    clearTimeout(timers.current.max);
  }

  const finish = () => {
    clearTimers();
    rec.current = null;
    if (cancelled.current) return;
    const said = finalText.current.trim();
    if (!said) {
      setStatus((s) => (s.kind === "error" ? s : { kind: "error", message: ERRORS["no-speech"] }));
      return;
    }
    const { categories: cats, banks: bs, onResult: fill, t: terms } = latest.current;
    const result = parseSpoken(said, { today: todayKey(), categories: cats, banks: bs });
    if (!result.entries.length) {
      setStatus({ kind: "error", message: `We heard “${said}” but couldn't find an expense in it. Try something like “Dosa 220 from cash”.` });
      return;
    }
    const notes = fill(result, said);
    // What was picked from the words, so it's clear they were understood.
    const filed: string[] = [];
    if (result.category) filed.push(`${terms.category[0].toUpperCase()}${terms.category.slice(1)}: ${result.category}`);
    if (result.source) filed.push(`Account: ${result.source.bankName ?? "Cash in hand"}`);
    setStatus({ kind: "done", text: said, notes, count: result.entries.length, filed });
  };

  const requestStop = () => {
    stopRequested.current = true;
    clearTimers();
    rec.current?.stop();
  };

  const armSilence = (ms = SILENCE_MS) => {
    clearTimeout(timers.current.silence);
    timers.current.silence = setTimeout(requestStop, ms);
  };

  /** One recognizer. Phones end it after a short pause even in continuous mode; then a new one carries on. */
  const run = () => {
    const Cls = recognizerClass();
    if (!Cls) return;
    const before = finalText.current;
    // Words shown but not yet confirmed by this recognizer.
    let pending = "";
    const r = new Cls();
    r.lang = speechLang();
    r.continuous = true;
    r.interimResults = true;
    r.maxAlternatives = 3;
    r.onresult = (e) => {
      const { final, interim } = readResults(e.results);
      finalText.current = joinText(before, final);
      pending = interim;
      setStatus({ kind: "listening", text: joinText(finalText.current, interim) });
      armSilence();
    };
    r.onerror = (e) => {
      if (e.error === "aborted") return;
      // "no-speech" with words already heard just means they paused.
      if (e.error === "no-speech" && finalText.current) return;
      cancelled.current = true; // keep this message rather than parsing
      clearTimers();
      setStatus({ kind: "error", message: ERRORS[e.error] ?? "Voice input stopped unexpectedly. Please try again." });
    };
    r.onend = () => {
      if (rec.current !== r) return;
      // Stopping (or a phone ending the session) can drop the last words before they're
      // confirmed; keep what was on screen rather than losing it.
      if (pending) finalText.current = joinText(finalText.current, pending);
      pending = "";
      if (!cancelled.current && !stopRequested.current) run();
      else finish();
    };
    rec.current = r;
    try {
      r.start();
    } catch {
      rec.current = null;
      clearTimers();
      setStatus({ kind: "error", message: "Couldn't start the microphone. Please try again." });
    }
  };

  const listen = () => {
    if (!recognizerClass()) return;
    rec.current?.abort();
    rec.current = null;
    cancelled.current = false;
    stopRequested.current = false;
    finalText.current = "";
    setStatus({ kind: "listening", text: "" });
    armSilence(FIRST_WORD_MS);
    timers.current.max = setTimeout(requestStop, MAX_MS);
    run();
  };

  const start = () => {
    let ok = false;
    try {
      ok = localStorage.getItem(CONSENT_KEY) === "1";
    } catch {}
    if (ok) listen();
    else setStatus({ kind: "consent" });
  };

  const agree = () => {
    try {
      localStorage.setItem(CONSENT_KEY, "1");
    } catch {}
    listen();
  };

  const stop = requestStop;
  const cancel = () => {
    cancelled.current = true;
    clearTimers();
    rec.current?.abort();
    rec.current = null;
    setStatus({ kind: "idle" });
  };

  if (!supported) return null;

  const listening = status.kind === "listening";
  const close = () => setStatus({ kind: "idle" });
  // The bottom bar stretches every child; a panel takes its own row above the buttons instead.
  const box = "order-first !min-w-0 !basis-full rounded-xl border p-3 text-left";

  let panel: React.ReactNode = null;
  if (status.kind === "consent") {
    panel = (
      <div className={cn(box, "border-primary/30 bg-primary/5")} role="dialog" aria-label="Before you use voice">
        <p className="flex items-center gap-2 text-sm font-medium">
          <Mic className="h-4 w-4 text-primary" /> Before you use voice
        </p>
        <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
          Your browser turns what you say into text using its own speech service (for example Google in Chrome, Apple in Safari). Totalio only gets the text, fills in the
          rows on this device, and saves nothing until you press Save.
        </p>
        {isBusiness && (
          <p className="mt-2 flex gap-1.5 rounded-md border border-warning/40 bg-warning/10 px-2 py-1.5 text-xs text-foreground">
            <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0 text-warning" />
            <span>
              Your business data is end-to-end encrypted, but your voice is heard by that speech service <span className="font-medium">before</span> it&apos;s encrypted.
              Type anything you&apos;d rather keep private.
            </span>
          </p>
        )}
        <div className="mt-2.5 flex flex-wrap gap-2">
          <Button type="button" size="sm" onClick={agree}>
            <Mic /> Got it, start
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={close}>
            Not now
          </Button>
        </div>
      </div>
    );
  } else if (status.kind === "listening") {
    panel = (
      <div className={cn(box, "flex items-center gap-3 border-primary/40 bg-primary/5")} role="status" aria-live="polite">
        <span className="relative flex h-10 w-10 shrink-0 items-center justify-center" aria-hidden>
          <span className="absolute inset-0 animate-ping rounded-full bg-primary/25" />
          <span className="relative flex h-10 w-10 items-center justify-center gap-[3px] rounded-full bg-primary text-primary-foreground">
            {[0, 0.25, 0.5, 0.15, 0.4].map((d, i) => (
              <span key={i} className={cn("voice-bar w-[3px] rounded-full bg-current", i % 2 ? "h-4" : "h-3")} style={{ animationDelay: `${d}s` }} />
            ))}
          </span>
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">Listening…</p>
          <p className={cn("truncate text-xs", status.text ? "text-foreground" : "text-muted-foreground")}>
            {status.text || "Eg: “Dosa 220 from cash, petrol 500 yesterday”"}
          </p>
        </div>
        <Button type="button" size="icon-sm" variant="ghost" onClick={cancel} aria-label="Cancel voice input">
          <X />
        </Button>
      </div>
    );
  } else if (status.kind === "done") {
    const warn = status.notes.length > 0;
    panel = (
      <div className={cn(box, "flex gap-3", warn ? "border-warning/40 bg-warning/10" : "border-success/30 bg-success/5")} role="status">
        <span className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary sm:flex">
          <Mic className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          <p className="flex items-center gap-1.5 text-sm font-medium">
            {warn ? <AlertTriangle className="h-4 w-4 shrink-0 text-warning" /> : <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />}
            Added {status.count} {status.count === 1 ? "row" : "rows"} from your voice
          </p>
          <p className="text-xs text-muted-foreground">
            You said: <span className="text-foreground">“{status.text}”</span>
          </p>
          {status.filed.length > 0 && <p className="text-xs font-medium text-foreground">{status.filed.join(" · ")}</p>}
          <p className="text-xs text-muted-foreground">Check the names, amounts and dates before saving.</p>
          {status.notes.length > 0 && (
            <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
              {status.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}
        </div>
        <Button type="button" size="icon-sm" variant="ghost" className="-mr-1 -mt-1 shrink-0" onClick={close} aria-label="Close">
          <X />
        </Button>
      </div>
    );
  } else if (status.kind === "error") {
    panel = (
      <div className={cn(box, "flex items-start gap-2 border-destructive/30 bg-destructive/5")} role="alert">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
        <p className="min-w-0 flex-1 text-xs text-destructive">{status.message}</p>
        <Button type="button" size="icon-sm" variant="ghost" className="-mr-1 shrink-0" onClick={close} aria-label="Close">
          <X />
        </Button>
      </div>
    );
  }

  // Always in the bar: a mic to start (again), a stop square while listening.
  const label = listening ? "Done speaking" : "Add by voice";
  return (
    <>
      {panel}
      <Button
        type="button"
        variant={listening ? "default" : "outline"}
        onClick={listening ? stop : start}
        aria-label={label}
        title={label}
        className={cn(
          "!flex-none rounded-full max-sm:w-11 max-sm:px-0 sm:order-first sm:mr-auto",
          !listening && "border-primary/40 text-primary",
          className,
        )}
      >
        {listening ? <Square className="fill-current" /> : <Mic />}
        <span className="max-sm:sr-only">{listening ? "Done" : "Add by voice"}</span>
      </Button>
    </>
  );
}
