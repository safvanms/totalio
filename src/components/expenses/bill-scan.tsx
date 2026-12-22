"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Camera, CheckCircle2, Loader2, ScanLine, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { parseBillText } from "@/lib/bill-parse";
import { isPicture, readBillText, type OcrProgress } from "@/lib/ocr";
import { todayKey } from "@/lib/dates";
import { cn } from "@/lib/utils";
import type { BillScanResult } from "@/lib/bill-scan-types";
import type { Category } from "@/lib/types";
import { useFormat } from "@/hooks/use-settings";

/** "total": one expense for the whole bill. "items": one expense per line on the bill. */
export type BillFillMode = "total" | "items";
export interface BillFillOptions {
  mode: BillFillMode;
  /** Replace what the previous reading filled: the same bill in another mode, or another bill in its place. */
  replace: boolean;
}

/*
 * "Add from a bill" for the Add expense form: take a photo or pick a file,
 * it is read on this device (free, nothing uploaded), and the form is filled
 * in for the user to check before saving.
 */

const MAX_FILE_BYTES = 15 * 1024 * 1024;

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
  | { kind: "reading"; preview: string | null; progress: OcrProgress }
  | { kind: "done"; preview: string | null; notes: string[]; low: boolean; result: BillScanResult; mode: BillFillMode }
  | { kind: "error"; message: string };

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
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const camera = useRef<HTMLInputElement>(null);
  const upload = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  const previewUrl = useRef<string | null>(null);
  /** A bill has filled the form: the next one ("Use another bill", "Retake") takes its place. */
  const filled = useRef(false);

  const dropPreview = () => {
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    previewUrl.current = null;
  };
  useEffect(
    () => () => {
      abort.current?.abort();
      dropPreview();
    },
    [],
  );

  const read = async (file: File | undefined) => {
    if (!file) return;
    abort.current?.abort();
    dropPreview();
    if (file.size > MAX_FILE_BYTES) {
      setStatus({ kind: "error", message: "This file is larger than 15 MB. Try a photo or screenshot of the bill." });
      return;
    }
    if (file.type.startsWith("image/")) previewUrl.current = URL.createObjectURL(file);
    const ctrl = new AbortController();
    abort.current = ctrl;
    const preview = previewUrl.current;
    setStatus({ kind: "reading", preview, progress: { stage: "loading", progress: 0 } });
    try {
      const onProgress = (progress: OcrProgress) => {
        if (!ctrl.signal.aborted) setStatus({ kind: "reading", preview, progress });
      };
      let result = parseBillText(await readBillText(file, onProgress, ctrl.signal), todayKey());
      if (ctrl.signal.aborted) return;
      // Unsure of the total: read the plain picture as well and keep whichever reading is surer.
      if (isPicture(file) && (result.total == null || result.confidence === "low" || result.problem)) {
        const plain = parseBillText(await readBillText(file, onProgress, ctrl.signal, false), todayKey());
        if (ctrl.signal.aborted) return;
        if (readingScore(plain) > readingScore(result)) result = plain;
      }
      if (!result.isBill || (result.total == null && !result.date && !result.merchant)) {
        setStatus({ kind: "error", message: result.problem ?? "We couldn't read this bill. Try a sharper photo in good light, with the whole bill flat in view." });
        return;
      }
      const notes = onResult(result, { mode: "total", replace: filled.current });
      filled.current = true;
      setStatus({ kind: "done", preview, notes, low: result.confidence === "low", result, mode: "total" });
    } catch (e) {
      if (ctrl.signal.aborted || (e instanceof DOMException && e.name === "AbortError")) return;
      console.error("bill reading failed", e);
      const known = e instanceof Error && /format|choose|PDF/.test(e.message);
      setStatus({ kind: "error", message: known ? (e as Error).message : "We couldn't read this bill on your device. Please try again, or fill it in by hand." });
    }
  };

  const cancel = () => {
    abort.current?.abort();
    dropPreview();
    setStatus({ kind: "idle" });
  };

  const onPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    void read(e.target.files?.[0]);
    e.target.value = ""; // picking the same file again still works
  };
  const pickers = (
    <>
      {/* capture: opens the camera straight away on phones (desktops just show the file picker) */}
      <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={onPick} />
      <input ref={upload} type="file" accept="image/*,application/pdf" className="hidden" onChange={onPick} />
    </>
  );

  const buttons = (again = false) => (
    <div className="flex flex-wrap gap-2">
      <Button type="button" size="sm" variant={again ? "ghost" : "default"} onClick={() => camera.current?.click()} className="md:hidden">
        <Camera /> {again ? "Retake" : "Take photo"}
      </Button>
      <Button type="button" size="sm" variant={again ? "ghost" : "outline"} onClick={() => upload.current?.click()}>
        <Upload /> {again ? "Use another bill" : "Upload bill"}
      </Button>
    </div>
  );

  if (status.kind === "reading") {
    const { stage, progress } = status.progress;
    return (
      <div className="flex items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 p-3" role="status" aria-live="polite">
        <Thumb src={status.preview} loading />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">{stage === "loading" ? "Getting the bill reader ready…" : "Reading your bill…"}</p>
          <p className="text-xs text-muted-foreground">{stage === "loading" ? "The first time takes a little longer." : "On your device. Nothing is uploaded."}</p>
          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-primary/15">
            <div
              className={cn("h-full rounded-full bg-primary transition-[width] duration-300", stage === "loading" && "w-1/4 animate-pulse")}
              style={stage === "reading" ? { width: `${Math.max(8, Math.round(progress * 100))}%` } : undefined}
            />
          </div>
        </div>
        <Button type="button" size="icon-sm" variant="ghost" onClick={cancel} aria-label="Stop reading the bill">
          <X />
        </Button>
        {pickers}
      </div>
    );
  }

  if (status.kind === "done") {
    const warn = status.notes.length > 0 || status.low;
    const items = status.result.items.filter((i) => i.amount != null);
    const canSplit = allowItems && items.length >= 2;
    const choose = (mode: BillFillMode) => {
      if (mode === status.mode) return;
      const notes = onResult(status.result, { mode, replace: true });
      setStatus({ ...status, mode, notes });
    };
    return (
      <div className={cn("flex gap-3 rounded-xl border p-3", warn ? "border-warning/40 bg-warning/10" : "border-success/30 bg-success/5")} role="status">
        <Thumb src={status.preview} />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="flex items-center gap-1.5 text-sm font-medium">
            {warn ? <AlertTriangle className="h-4 w-4 shrink-0 text-warning" /> : <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />}
            Filled from your bill
          </p>
          {/* Always shown: the bill is read by rules on the device, which can misread a photo. */}
          <p className="flex gap-1.5 rounded-md border border-warning/40 bg-warning/10 px-2 py-1.5 text-xs text-foreground">
            <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0 text-warning" />
            <span>
              <span className="font-medium">These entries were read automatically and can have mistakes.</span>{" "}
              <span className="text-muted-foreground">Check every name, amount and date before saving.</span>
            </span>
          </p>
          {canSplit && (
            <div role="radiogroup" aria-label="Add the bill as" className="my-1.5 grid grid-cols-2 gap-1 rounded-lg bg-background/60 p-1">
              {(
                [
                  ["total", "Full amount", status.result.total != null ? money(status.result.total) : "1 entry"],
                  ["items", "Each item", `${items.length} entries`],
                ] as const
              ).map(([mode, label, sub]) => (
                <button
                  key={mode}
                  type="button"
                  role="radio"
                  aria-checked={status.mode === mode}
                  onClick={() => choose(mode)}
                  className={cn(
                    "flex min-w-0 flex-col items-center rounded-md px-2 py-1.5 text-xs font-medium transition-colors",
                    status.mode === mode ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <span>{label}</span>
                  <span className={cn("tabular text-[11px] font-normal", status.mode === mode ? "text-primary-foreground/80" : "text-muted-foreground")}>{sub}</span>
                </button>
              ))}
            </div>
          )}
          {status.notes.length > 0 && (
            <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
              {status.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}
          {buttons(true)}
        </div>
        {pickers}
      </div>
    );
  }

  return (
    <div className="rounded-2xl border bg-card p-3 md:rounded-xl md:border-dashed md:border-primary/40 md:bg-primary/[0.03]">
      {/* Phones: a card with round Photo / Upload buttons. */}
      <div className="flex items-center gap-3 md:hidden">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10">
          <ScanLine className="h-[22px] w-[22px] text-primary" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold">Scan a bill</p>
          <p className="text-xs text-muted-foreground">Capture your bill and add instantly</p>
        </div>
        <RoundAction icon={Camera} label="Photo" onClick={() => camera.current?.click()} />
        <RoundAction icon={Upload} label="Upload" onClick={() => upload.current?.click()} />
      </div>
      <div className="hidden gap-2.5 md:flex md:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <ScanLine className="h-4 w-4 shrink-0 text-primary" />
          <p className="text-sm font-medium">Scan a bill</p>
        </div>
        {buttons()}
      </div>
      {status.kind === "error" && (
        <p role="alert" className="mt-2.5 flex gap-1.5 text-xs text-destructive">
          <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" /> {status.message}
        </p>
      )}
      {pickers}
    </div>
  );
}

/** A round icon button with its label underneath (the Scan a bill card on phones). */
function RoundAction({ icon: I, label, onClick }: { icon: typeof Camera; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex shrink-0 flex-col items-center gap-1 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:opacity-70">
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary/10">
        <I className="h-5 w-5 text-primary" />
      </span>
      <span className="text-[11px] font-medium">{label}</span>
    </button>
  );
}

/** How sure a reading is: a total, a confident one, with no doubts noted, and a date. */
function readingScore(r: ReturnType<typeof parseBillText>): number {
  if (!r.isBill) return -1;
  return (r.total != null ? 4 : 0) + (r.confidence === "high" ? 2 : r.confidence === "medium" ? 1 : 0) + (r.problem ? 0 : 1) + (r.date ? 1 : 0);
}

function Thumb({ src, loading }: { src: string | null; loading?: boolean }) {
  return (
    <span className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="Your bill" className="h-full w-full object-cover" />
      ) : (
        <ScanLine className="h-5 w-5 text-muted-foreground" />
      )}
      {loading && (
        <span className="absolute inset-0 flex items-center justify-center bg-background/60">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
        </span>
      )}
    </span>
  );
}
