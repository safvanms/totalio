import * as React from "react";
import { ActivityIndicator, Linking, Pressable, View } from "react-native";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { extractTextFromImage, isSupported as ocrSupported } from "expo-text-extractor";
import { AlertTriangle, Camera, CheckCircle2, ImageUp, ScanLine, Upload, X, type LucideIcon } from "lucide-react-native";
import { Button, Icon, Text } from "~/components/ui";
import { useFormat } from "~/hooks/use-settings";
import { cn } from "~/lib/utils";
import { parseBillText } from "@/lib/bill-parse";
import { todayKey } from "@/lib/dates";
import type { BillScanResult } from "@/lib/bill-scan-types";
import type { Category } from "@/lib/types";

/** "total": one expense for the whole bill. "items": one expense per line on the bill. */
export type BillFillMode = "total" | "items";
export interface BillFillOptions {
  mode: BillFillMode;
  /** Replace what the previous reading filled: the same bill in another mode, or another bill in its place. */
  replace: boolean;
}

/*
 * "Add from a bill" (the website's BillScan): take a photo or pick one, the text is
 * read on the phone (ML Kit on Android, Apple's Vision on iOS — nothing is uploaded),
 * and the form is filled in for the person to check before saving.
 */

/** Find the user's category for what the bill says (an exact name first, then a loose match on the kind of spending). */
export function matchCategory(result: BillScanResult, categories: Category[]): Category | null {
  if (!categories.length) return null;
  const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  if (result.category) {
    const exact = categories.find((c) => c.name === result.category);
    if (exact) return exact;
  }
  const words = (s: string) => norm(s).split(" ").filter((w) => w.length > 2);
  const wanted = new Set([...words(result.categoryHint), ...words(result.merchant ?? ""), ...words(result.title)]);
  let best: { c: Category; score: number } | null = null;
  for (const c of categories) {
    const name = norm(c.name);
    let score = 0;
    if (result.categoryHint && (name.includes(norm(result.categoryHint)) || norm(result.categoryHint).includes(name))) score += 3;
    for (const w of words(c.name)) {
      for (const x of wanted) if (x.startsWith(w.slice(0, 5)) || w.startsWith(x.slice(0, 5))) score += 1;
    }
    if (score > (best?.score ?? 0)) best = { c, score };
  }
  return best && best.score >= 2 ? best.c : null;
}

type Status =
  | { kind: "idle" }
  | { kind: "reading"; preview: string | null }
  | { kind: "done"; preview: string | null; notes: string[]; low: boolean; result: BillScanResult; mode: BillFillMode }
  | { kind: "error"; message: string; settings?: boolean };

export function BillScan({
  onResult,
  allowItems = false,
}: {
  /** Fill the form; returns notes for anything the user should double-check. */
  onResult: (result: BillScanResult, options: BillFillOptions) => string[];
  /** Offer "Each item" (one entry per line on the bill) besides "Full amount". */
  allowItems?: boolean;
}) {
  const { money } = useFormat();
  const [status, setStatus] = React.useState<Status>({ kind: "idle" });
  const run = React.useRef(0);
  /** A bill has filled the form: the next one ("Use another bill", "Retake") takes its place. */
  const filled = React.useRef(false);
  React.useEffect(
    () => () => {
      run.current++;
    },
    [],
  );

  const pick = async (from: "camera" | "library") => {
    try {
      if (from === "camera") {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          setStatus({ kind: "error", message: "Camera access is off for Totalio. Allow it in Settings, or choose a photo instead.", settings: !perm.canAskAgain });
          return;
        }
      }
      const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 1, allowsEditing: false, exif: false };
      const r = from === "camera" ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
      if (r.canceled || !r.assets?.[0]) return;
      await read(r.assets[0].uri, Math.max(r.assets[0].width, r.assets[0].height), r.assets[0].width);
    } catch (e) {
      console.warn("bill picker failed", e);
      setStatus({ kind: "error", message: "Couldn't open the camera or photos. Please try again." });
    }
  };

  const read = async (uri: string, longest: number, width: number) => {
    const id = ++run.current;
    setStatus({ kind: "reading", preview: uri });
    try {
      const lines = await extractTextFromImage(uri);
      if (id !== run.current) return;
      let result = parseBillText(lines.join("\n"), todayKey());
      // Unsure of the total: read the photo again at another size (small print reads better larger,
      // huge photos better smaller) and keep whichever reading is surer.
      if (result.total == null || result.confidence === "low" || result.problem) {
        const again = await readResized(uri, longest, width);
        if (id !== run.current) return;
        if (again && readingScore(again) > readingScore(result)) result = again;
      }
      if (!result.isBill || (result.total == null && !result.date && !result.merchant)) {
        setStatus({ kind: "error", message: result.problem ?? "We couldn't read this bill. Try a sharper photo in good light, with the whole bill flat in view." });
        return;
      }
      const notes = onResult(result, { mode: "total", replace: filled.current });
      filled.current = true;
      setStatus({ kind: "done", preview: uri, notes, low: result.confidence === "low", result, mode: "total" });
    } catch (e) {
      if (id !== run.current) return;
      console.warn("bill reading failed", e);
      setStatus({ kind: "error", message: "We couldn't read this bill on your phone. Please try again, or fill it in by hand." });
    }
  };

  const cancel = () => {
    run.current++;
    setStatus({ kind: "idle" });
  };

  if (!ocrSupported) return null;

  const buttons = (again = false) => (
    <View className="flex-row flex-wrap gap-2">
      <Button size="sm" variant={again ? "ghost" : "default"} icon={Camera} onPress={() => pick("camera")}>
        {again ? "Retake" : "Take photo"}
      </Button>
      <Button size="sm" variant={again ? "ghost" : "outline"} icon={ImageUp} onPress={() => pick("library")}>
        {again ? "Use another bill" : "Choose photo"}
      </Button>
    </View>
  );

  if (status.kind === "reading") {
    return (
      <View accessibilityRole="progressbar" accessibilityLabel="Reading your bill" className="flex-row items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 p-3">
        <Thumb src={status.preview} loading />
        <View className="min-w-0 flex-1">
          <Text className="text-sm font-medium">Reading your bill…</Text>
          <Text className="text-xs text-muted-foreground">On your phone. Nothing is uploaded.</Text>
        </View>
        <Button size="icon-sm" variant="ghost" icon={X} accessibilityLabel="Stop reading the bill" onPress={cancel} />
      </View>
    );
  }

  if (status.kind === "done") {
    const warn = status.notes.length > 0 || status.low;
    const items = status.result.items.filter((i) => i.amount != null);
    const canItems = allowItems && items.length >= 2;
    const choose = (mode: BillFillMode) => {
      if (mode === status.mode) return;
      const notes = onResult(status.result, { mode, replace: true });
      setStatus({ ...status, mode, notes });
    };
    return (
      <View className={cn("flex-row gap-3 rounded-xl border p-3", warn ? "border-warning/40 bg-warning/10" : "border-success/30 bg-success/5")}>
        <Thumb src={status.preview} />
        <View className="min-w-0 flex-1 gap-1.5">
          <View className="flex-row items-center gap-1.5">
            <Icon as={warn ? AlertTriangle : CheckCircle2} size={16} className={warn ? "text-warning" : "text-success"} />
            <Text className="text-sm font-medium">Filled from your bill</Text>
          </View>
          {/* Always shown: the bill is read by rules on the phone, which can misread a photo. */}
          <View className="flex-row gap-1.5 rounded-md border border-warning/40 bg-warning/10 px-2 py-1.5">
            <Icon as={AlertTriangle} size={14} className="mt-px text-warning" />
            <Text className="flex-1 text-xs">
              <Text className="text-xs font-medium">These entries were read automatically and can have mistakes.</Text>{" "}
              <Text className="text-xs text-muted-foreground">Check every name, amount and date before saving.</Text>
            </Text>
          </View>
          {canItems && (
            <View accessibilityRole="radiogroup" accessibilityLabel="Add the bill as" className="my-1 flex-row gap-1 rounded-lg bg-background/60 p-1">
              {(
                [
                  ["total", "Full amount", status.result.total != null ? money(status.result.total) : "1 entry"],
                  ["items", "Each item", `${items.length} entries`],
                ] as const
              ).map(([mode, label, sub]) => {
                const on = status.mode === mode;
                return (
                  <Pressable
                    key={mode}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    onPress={() => choose(mode)}
                    className={cn("min-w-0 flex-1 items-center rounded-md px-2 py-1.5", on ? "bg-primary shadow-sm" : "shadow-none")}
                  >
                    <Text className={cn("text-xs font-medium", on ? "text-primary-foreground" : "text-muted-foreground")}>{label}</Text>
                    <Text numberOfLines={1} className={cn("text-[11px]", on ? "text-primary-foreground/80" : "text-muted-foreground")}>
                      {sub}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}
          {status.notes.length > 0 && (
            <View className="gap-0.5">
              {status.notes.map((n) => (
                <Text key={n} className="text-xs text-muted-foreground">
                  • {n}
                </Text>
              ))}
            </View>
          )}
          {buttons(true)}
        </View>
      </View>
    );
  }

  return (
    <View className="rounded-2xl border border-border bg-card p-3">
      <View className="flex-row items-center gap-3">
        <View className="h-11 w-11 items-center justify-center rounded-xl bg-primary/10">
          <Icon as={ScanLine} size={22} className="text-primary" />
        </View>
        <View className="min-w-0 flex-1">
          <Text className="text-[15px] font-semibold">Scan a bill</Text>
          <Text className="text-xs text-muted-foreground">Capture your bill and add instantly</Text>
        </View>
        <RoundAction icon={Camera} label="Photo" onPress={() => pick("camera")} />
        <RoundAction icon={Upload} label="Upload" onPress={() => pick("library")} />
      </View>
      {status.kind === "error" && (
        <View accessibilityRole="alert" className="mt-2.5 flex-row gap-1.5">
          <Icon as={AlertTriangle} size={14} className="mt-px text-destructive" />
          <Text className="flex-1 text-xs text-destructive">
            {status.message}
            {status.settings ? (
              <Text className="text-xs font-medium text-primary" onPress={() => Linking.openSettings()}>
                {" "}
                Open Settings
              </Text>
            ) : null}
          </Text>
        </View>
      )}
    </View>
  );
}

/** How sure a reading is: a total, a confident one, with no doubts noted, and a date. */
function readingScore(r: BillScanResult): number {
  if (!r.isBill) return -1;
  return (r.total != null ? 4 : 0) + (r.confidence === "high" ? 2 : r.confidence === "medium" ? 1 : 0) + (r.problem ? 0 : 1) + (r.date ? 1 : 0);
}

/** Read the bill again from a resized copy of the photo; null if that fails. */
async function readResized(uri: string, longest: number, width: number): Promise<BillScanResult | null> {
  if (!longest || !width) return null;
  const target = longest > 2200 ? 1800 : Math.min(3000, longest * 1.6);
  try {
    const image = await ImageManipulator.manipulate(uri).resize({ width: Math.round((width * target) / longest) }).renderAsync();
    const saved = await image.saveAsync({ format: SaveFormat.PNG });
    return parseBillText((await extractTextFromImage(saved.uri)).join("\n"), todayKey());
  } catch (e) {
    console.warn("second bill reading failed", e);
    return null;
  }
}

/** A round icon button with its label underneath (the Scan a bill card). */
function RoundAction({ icon, label, onPress }: { icon: LucideIcon; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={4} className="items-center gap-1 active:opacity-70">
      <View className="h-11 w-11 items-center justify-center rounded-full bg-primary/10">
        <Icon as={icon} size={20} className="text-primary" />
      </View>
      <Text className="text-[11px] font-medium">{label}</Text>
    </Pressable>
  );
}

function Thumb({ src, loading }: { src: string | null; loading?: boolean }) {
  return (
    <View className="h-12 w-12 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted">
      {src ? <Image source={{ uri: src }} style={{ width: "100%", height: "100%" }} contentFit="cover" accessibilityLabel="Your bill" /> : <Icon as={ScanLine} size={20} className="text-muted-foreground" />}
      {loading && (
        <View className="absolute inset-0 items-center justify-center bg-background/60">
          <ActivityIndicator size="small" />
        </View>
      )}
    </View>
  );
}
