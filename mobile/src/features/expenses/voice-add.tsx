import * as React from "react";
import { Linking, Platform, View } from "react-native";
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent, type ExpoSpeechRecognitionResultEvent } from "expo-speech-recognition";
import { AlertTriangle, CheckCircle2, Mic, Square, X } from "lucide-react-native";
import { Button, Icon, Text } from "~/components/ui";
import { useIsBusiness, useTerms } from "~/hooks/use-terms";
import { kv, KEYS } from "~/lib/storage";
import { cn } from "~/lib/utils";
import { todayKey } from "@/lib/dates";
import { parseSpoken, type SpokenResult } from "@/lib/voice-parse";

/**
 * Voice input is off on the website for now ("not reliable enough"), so it is off here
 * too. Flip this to bring "Add by voice" back in Quick add (the phone's own speech
 * recogniser is used, see app.config.ts expo-speech-recognition plugin).
 */
export const VOICE_INPUT_ENABLED = false;

const CONSENT_KEY = `${KEYS.prefs}.voiceConsent`;
const SILENCE_MS = 4000;
const FIRST_WORD_MS = 8000;
const MAX_MS = 60_000;

const ERRORS: Record<string, string> = {
  "not-allowed": "Microphone or speech access is off for Totalio. Allow it in Settings, then try again.",
  "service-not-allowed": "Speech recognition isn't available on this phone.",
  "audio-capture": "The microphone couldn't be used. Close other apps using it and try again.",
  network: "Voice input needs an internet connection. Check your connection and try again.",
  "no-speech": "We didn't hear anything. Tap Speak and say the expense.",
  "speech-timeout": "We didn't hear anything. Tap Speak and say the expense.",
  "language-not-supported": "Voice input isn't available for your language on this phone.",
};

/** The rules read English: Indian English for someone in India (it knows "lakh" and Indian food names). */
function speechLang(): string {
  let tz = "";
  let locale = "en-US";
  try {
    tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
    locale = Intl.NumberFormat().resolvedOptions().locale ?? locale;
  } catch {}
  if (/^Asia\/(Kolkata|Calcutta)$/.test(tz) || /-IN$/i.test(locale)) return "en-IN";
  return /^en\b/i.test(locale) ? locale : "en-US";
}

/** The alternative most likely to hold an amount: the top one, unless only another has digits. */
function best(e: ExpoSpeechRecognitionResultEvent): string {
  let first = "";
  for (const r of e.results) {
    const t = r.transcript?.trim();
    if (!t) continue;
    if (/\d/.test(t)) return t;
    first ||= t;
  }
  return first;
}

const joinText = (...parts: string[]) => parts.join(" ").replace(/\s+/g, " ").trim();

type Status =
  | { kind: "idle" }
  | { kind: "consent" }
  | { kind: "listening"; text: string }
  | { kind: "done"; text: string; notes: string[]; count: number; filed: string[] }
  | { kind: "error"; message: string; settings?: boolean };

/** "Add by voice" (the website's VoiceAdd): say expenses, they're parsed on the phone into rows. */
export function VoiceAdd({ onResult, categories, banks }: { onResult: (result: SpokenResult, said: string) => string[]; categories: string[]; banks: string[] }) {
  const isBusiness = useIsBusiness();
  const t = useTerms();
  const [status, setStatus] = React.useState<Status>({ kind: "idle" });
  const finals = React.useRef("");
  const interim = React.useRef("");
  const active = React.useRef(false);
  const cancelled = React.useRef(false);
  const timers = React.useRef<{ silence?: ReturnType<typeof setTimeout>; max?: ReturnType<typeof setTimeout> }>({});
  const latest = React.useRef({ onResult, categories, banks, t });
  latest.current = { onResult, categories, banks, t };

  const clearTimers = () => {
    clearTimeout(timers.current.silence);
    clearTimeout(timers.current.max);
  };
  const requestStop = () => {
    clearTimers();
    ExpoSpeechRecognitionModule.stop();
  };
  const armSilence = (ms = SILENCE_MS) => {
    clearTimeout(timers.current.silence);
    timers.current.silence = setTimeout(requestStop, ms);
  };

  React.useEffect(
    () => () => {
      clearTimers();
      if (active.current) ExpoSpeechRecognitionModule.abort();
    },
    [],
  );

  useSpeechRecognitionEvent("result", (e) => {
    if (!active.current) return;
    const text = best(e);
    if (e.isFinal) {
      finals.current = joinText(finals.current, text);
      interim.current = "";
    } else interim.current = text;
    setStatus({ kind: "listening", text: joinText(finals.current, interim.current) });
    armSilence();
  });

  useSpeechRecognitionEvent("error", (e) => {
    if (!active.current || e.error === "aborted") return;
    if ((e.error === "no-speech" || e.error === "speech-timeout") && (finals.current || interim.current)) return;
    cancelled.current = true;
    clearTimers();
    setStatus({ kind: "error", message: ERRORS[e.error] ?? "Voice input stopped unexpectedly. Please try again.", settings: e.error === "not-allowed" });
  });

  useSpeechRecognitionEvent("end", () => {
    if (!active.current) return;
    active.current = false;
    clearTimers();
    if (cancelled.current) return;
    const said = joinText(finals.current, interim.current);
    if (!said) return setStatus({ kind: "error", message: ERRORS["no-speech"] });
    const { categories: cats, banks: bs, onResult: fill, t: terms } = latest.current;
    const result = parseSpoken(said, { today: todayKey(), categories: cats, banks: bs });
    if (!result.entries.length) {
      return setStatus({ kind: "error", message: `We heard “${said}” but couldn't find an expense in it. Try something like “Dosa 220 from cash”.` });
    }
    const notes = fill(result, said);
    const filed: string[] = [];
    if (result.category) filed.push(`${terms.category[0].toUpperCase()}${terms.category.slice(1)}: ${result.category}`);
    if (result.source) filed.push(`Account: ${result.source.bankName ?? "Cash in hand"}`);
    setStatus({ kind: "done", text: said, notes, count: result.entries.length, filed });
  });

  const listen = async () => {
    const perm = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (!perm.granted) return setStatus({ kind: "error", message: ERRORS["not-allowed"], settings: true });
    finals.current = "";
    interim.current = "";
    cancelled.current = false;
    active.current = true;
    setStatus({ kind: "listening", text: "" });
    armSilence(FIRST_WORD_MS);
    timers.current.max = setTimeout(requestStop, MAX_MS);
    try {
      ExpoSpeechRecognitionModule.start({
        lang: speechLang(),
        interimResults: true,
        maxAlternatives: 3,
        continuous: true,
        addsPunctuation: false,
        contextualStrings: [...categories, ...banks].slice(0, 100),
        iosTaskHint: "dictation",
      });
    } catch {
      active.current = false;
      clearTimers();
      setStatus({ kind: "error", message: "Couldn't start the microphone. Please try again." });
    }
  };

  const start = () => (kv.getJSON(CONSENT_KEY, false) ? void listen() : setStatus({ kind: "consent" }));
  const agree = () => {
    kv.setJSON(CONSENT_KEY, true);
    void listen();
  };
  const cancel = () => {
    cancelled.current = true;
    clearTimers();
    ExpoSpeechRecognitionModule.abort();
    setStatus({ kind: "idle" });
  };
  const close = () => setStatus({ kind: "idle" });

  if (!ExpoSpeechRecognitionModule.isRecognitionAvailable()) return null;
  const listening = status.kind === "listening";
  const box = "rounded-xl border p-3";

  let panel: React.ReactNode = null;
  if (status.kind === "consent") {
    panel = (
      <View className={cn(box, "border-primary/30 bg-primary/5")}>
        <View className="flex-row items-center gap-2">
          <Icon as={Mic} size={16} className="text-primary" />
          <Text className="text-sm font-medium">Before you use voice</Text>
        </View>
        <Text className="mt-1.5 text-xs leading-5 text-muted-foreground">
          Your phone turns what you say into text using its speech service ({Platform.OS === "ios" ? "Apple" : "Google"}). Totalio only gets the text, fills in the rows on this
          phone, and saves nothing until you press Save.
        </Text>
        {isBusiness && (
          <View className="mt-2 flex-row gap-1.5 rounded-md border border-warning/40 bg-warning/10 px-2 py-1.5">
            <Icon as={AlertTriangle} size={14} className="mt-px text-warning" />
            <Text className="flex-1 text-xs">Your voice is heard by that speech service before it's saved. Type anything you'd rather keep private.</Text>
          </View>
        )}
        <View className="mt-2.5 flex-row flex-wrap gap-2">
          <Button size="sm" icon={Mic} onPress={agree}>
            Got it, start
          </Button>
          <Button size="sm" variant="ghost" onPress={close}>
            Not now
          </Button>
        </View>
      </View>
    );
  } else if (status.kind === "listening") {
    panel = (
      <View accessibilityLiveRegion="polite" className={cn(box, "flex-row items-center gap-3 border-primary/40 bg-primary/5")}>
        <View className="h-10 w-10 items-center justify-center rounded-full bg-primary">
          <Icon as={Mic} size={18} className="text-primary-foreground" />
        </View>
        <View className="min-w-0 flex-1">
          <Text className="text-sm font-medium">Listening…</Text>
          <Text numberOfLines={2} className={cn("text-xs", status.text ? "text-foreground" : "text-muted-foreground")}>
            {status.text || "Eg: “Dosa 220 from cash, petrol 500 yesterday”"}
          </Text>
        </View>
        <Button size="icon-sm" variant="ghost" icon={X} accessibilityLabel="Cancel voice input" onPress={cancel} />
      </View>
    );
  } else if (status.kind === "done") {
    const warn = status.notes.length > 0;
    panel = (
      <View className={cn(box, "flex-row gap-3", warn ? "border-warning/40 bg-warning/10" : "border-success/30 bg-success/5")}>
        <View className="min-w-0 flex-1 gap-1">
          <View className="flex-row items-center gap-1.5">
            <Icon as={warn ? AlertTriangle : CheckCircle2} size={16} className={warn ? "text-warning" : "text-success"} />
            <Text className="text-sm font-medium">
              Added {status.count} {status.count === 1 ? "row" : "rows"} from your voice
            </Text>
          </View>
          <Text className="text-xs text-muted-foreground">
            You said: <Text className="text-xs">“{status.text}”</Text>
          </Text>
          {status.filed.length > 0 && <Text className="text-xs font-medium">{status.filed.join(" · ")}</Text>}
          <Text className="text-xs text-muted-foreground">Check the names, amounts and dates before saving.</Text>
          {status.notes.map((n) => (
            <Text key={n} className="text-xs text-muted-foreground">
              • {n}
            </Text>
          ))}
        </View>
        <Button size="icon-sm" variant="ghost" icon={X} accessibilityLabel="Close" onPress={close} />
      </View>
    );
  } else if (status.kind === "error") {
    panel = (
      <View accessibilityRole="alert" className={cn(box, "flex-row items-start gap-2 border-destructive/30 bg-destructive/5")}>
        <Icon as={AlertTriangle} size={16} className="mt-0.5 text-destructive" />
        <Text className="min-w-0 flex-1 text-xs text-destructive">
          {status.message}
          {status.settings ? (
            <Text className="text-xs font-medium text-primary" onPress={() => Linking.openSettings()}>
              {" "}
              Open Settings
            </Text>
          ) : null}
        </Text>
        <Button size="icon-sm" variant="ghost" icon={X} accessibilityLabel="Close" onPress={close} />
      </View>
    );
  }

  return (
    <View className="gap-2">
      {panel}
      <Button
        variant={listening ? "default" : "outline"}
        icon={listening ? Square : Mic}
        className={cn("self-start rounded-full", !listening && "border-primary/40")}
        textClassName={listening ? undefined : "text-primary"}
        onPress={listening ? requestStop : start}
        accessibilityLabel={listening ? "Done speaking" : "Add by voice"}
      >
        {listening ? "Done" : "Add by voice"}
      </Button>
    </View>
  );
}
