"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, FileText, Lock, Pause, Play, RotateCcw, ShieldCheck, Upload } from "lucide-react";
import { shortName } from "@/lib/statement-parse";
import { DEMO_STATEMENT_ROWS } from "@/lib/demo-data";
import { cn } from "@/lib/utils";

/*
 * A 30-second, self-playing walkthrough of a bank-statement import, drawn in
 * HTML (no video). It mirrors what the import screen really does: the file is
 * read on the device, rows are checked against the balance, names are
 * shortened from the narration (with the app's own shortName), every expense
 * starts in "Bank Debits" and can be moved to any category, then it's saved.
 */

const STEPS = [
  { at: 0, title: "Download your statement", text: "From your net banking or bank app: PDF, Excel or CSV. No bank login to share." },
  { at: 5, title: "Drop it into Totalio", text: "On the website it's read right on your device. Password-protected PDFs work too." },
  { at: 10, title: "Every row is checked", text: "Amounts are matched against the running balance, and repeats are skipped." },
  { at: 17, title: "Move rows to your categories", text: "Expenses start in “Bank Debits”. Pick a category for any row you like." },
  { at: 24, title: "Save. Your balances update", text: "Spending, bank balance and charts are up to date in one click." },
] as const;
const LENGTH = 30;

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

export function StatementDemo({ className }: { className?: string }) {
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const started = useRef(false);
  const box = useRef<HTMLDivElement>(null);

  // Start when it scrolls into view (not for people who prefer reduced motion: they press Play).
  useEffect(() => {
    const el = box.current;
    if (!el || started.current) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !started.current) {
        started.current = true;
        setPlaying(true);
      }
    }, { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => setT((v) => (v + 0.1 >= LENGTH ? LENGTH : v + 0.1)), 100);
    return () => window.clearInterval(id);
  }, [playing]);
  useEffect(() => {
    if (t >= LENGTH) setPlaying(false);
  }, [t]);

  const step = STEPS.reduce((cur, s, i) => (t >= s.at ? i : cur), 0);
  const rows = useMemo(() => DEMO_STATEMENT_ROWS.map((r) => ({ ...r, short: shortName(r.narration) })), []);
  const total = rows.reduce((s, r) => s + r.amount, 0);
  // How many rows are visible / checked / categorised at this moment.
  const shown = step < 2 ? 0 : Math.min(rows.length, Math.floor((t - 10) / 0.9) + 1);
  const categorised = step < 3 ? 0 : Math.min(rows.length, Math.floor((t - 17.5) / 1) + 1);
  const reading = step === 1 ? Math.min(100, ((t - 5) / 4.5) * 100) : step > 1 ? 100 : 0;

  const go = (i: number) => {
    started.current = true;
    setT(STEPS[i].at + 0.01);
    setPlaying(true);
  };
  const toggle = () => {
    started.current = true;
    if (t >= LENGTH) setT(0);
    setPlaying((p) => (t >= LENGTH ? true : !p));
  };

  return (
    <div ref={box} className={cn("grid gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-center", className)}>
      {/* Steps */}
      <ol className="space-y-2" aria-label="Statement import, step by step">
        {STEPS.map((s, i) => (
          <li key={s.title}>
            <button
              type="button"
              onClick={() => go(i)}
              aria-current={i === step ? "step" : undefined}
              className={cn(
                "w-full rounded-2xl border p-4 text-left transition",
                i === step ? "border-primary/40 bg-card shadow-sm" : "border-transparent hover:bg-card/60",
              )}
            >
              <span className="flex items-center gap-3">
                <span
                  className={cn(
                    "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold",
                    i < step || t >= LENGTH ? "bg-success text-white" : i === step ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
                  )}
                >
                  {i < step || t >= LENGTH ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : i + 1}
                </span>
                <span className="text-[15.5px] font-semibold">{s.title}</span>
              </span>
              {i === step && <span className="mt-1.5 block pl-10 text-[14px] leading-relaxed text-muted-foreground">{s.text}</span>}
            </button>
          </li>
        ))}
      </ol>

      {/* Screen */}
      <div className="overflow-hidden rounded-[1.75rem] border bg-card shadow-[0_30px_70px_-40px_rgba(15,23,42,0.45)]">
        <div className="flex items-center gap-2 border-b bg-muted/40 px-4 py-2.5">
          <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
          <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
          <span className="ml-2 text-[12.5px] font-medium text-muted-foreground">Import a bank statement</span>
          <span className="ml-auto text-[11px] font-medium text-muted-foreground">Sample data</span>
        </div>

        <div className="min-h-[330px] p-4 sm:p-5" aria-live="polite">
          {step === 0 && (
            <div className="flex h-[300px] flex-col items-center justify-center gap-4 rounded-2xl border-2 border-dashed border-primary/30 bg-primary/[0.03] text-center">
              <div className="landing-bob flex items-center gap-3 rounded-xl border bg-background px-4 py-3 shadow-md">
                <FileText className="h-8 w-8 text-rose-500" />
                <div className="text-left">
                  <p className="text-[13.5px] font-semibold">SBI_Statement_Dec_2026.pdf</p>
                  <p className="text-[12px] text-muted-foreground">Downloaded from net banking · 84 KB</p>
                </div>
              </div>
              <p className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
                <Upload className="h-4 w-4" /> Drop a PDF, Excel or CSV statement here
              </p>
            </div>
          )}

          {step === 1 && (
            <div className="flex h-[300px] flex-col items-center justify-center gap-4 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <Lock className="h-7 w-7" />
              </span>
              <p className="text-[15px] font-semibold">Reading on this device…</p>
              <div className="h-2 w-64 max-w-full overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary transition-[width] duration-100" style={{ width: `${reading}%` }} />
              </div>
              <p className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
                <ShieldCheck className="h-4 w-4 text-success" /> The file isn&apos;t uploaded
              </p>
            </div>
          )}

          {step >= 2 && (
            <div>
              <div className="mb-3 flex items-center justify-between text-[12.5px]">
                <span className="font-semibold">
                  {step >= 4 ? `${rows.length} expenses saved` : `${shown} of ${rows.length} rows read`}
                </span>
                <span className="flex items-center gap-1 text-success">
                  <Check className="h-3.5 w-3.5" strokeWidth={3} /> Balance matches
                </span>
              </div>
              <ul className="space-y-1.5">
                {rows.slice(0, Math.max(shown, step >= 3 ? rows.length : 0)).map((r, i) => {
                  const cat = i < categorised;
                  return (
                    <li key={r.narration} className="landing-rise flex items-center gap-2.5 rounded-xl border bg-background px-3 py-2 text-[12.5px]">
                      <Check className="h-3.5 w-3.5 shrink-0 text-success" strokeWidth={3} />
                      <span className="w-11 shrink-0 text-muted-foreground">{r.date}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{r.short}</span>
                        <span className="block truncate text-[10.5px] text-muted-foreground">{r.narration}</span>
                      </span>
                      <span
                        className={cn(
                          "hidden shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] transition-colors sm:inline-flex",
                          cat ? "bg-card font-medium" : "text-muted-foreground",
                        )}
                      >
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: cat ? r.color : "#94a3b8" }} />
                        {cat ? r.category : "Bank Debits"}
                      </span>
                      <span className="w-[4.5rem] shrink-0 text-right font-semibold tabular-nums">{inr(r.amount)}</span>
                    </li>
                  );
                })}
              </ul>
              {step >= 4 && (
                <div className="landing-rise mt-3 grid grid-cols-2 gap-2 text-center">
                  <div className="rounded-xl bg-primary px-3 py-2.5 text-primary-foreground">
                    <p className="text-[11px] opacity-80">Spent this month</p>
                    <p className="text-[17px] font-semibold tabular-nums">{inr(total)}</p>
                  </div>
                  <div className="rounded-xl border bg-background px-3 py-2.5">
                    <p className="text-[11px] text-muted-foreground">SBI balance</p>
                    <p className="text-[17px] font-semibold tabular-nums">{inr(21870)}</p>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Controls */}
        <div className="flex items-center gap-3 border-t px-4 py-2.5">
          <button
            type="button"
            onClick={toggle}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-900 text-white dark:bg-white dark:text-slate-900"
            aria-label={t >= LENGTH ? "Replay" : playing ? "Pause" : "Play"}
          >
            {t >= LENGTH ? <RotateCcw className="h-4 w-4" /> : playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </button>
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Demo progress" aria-valuemin={0} aria-valuemax={LENGTH} aria-valuenow={Math.round(t)}>
            <div className="h-full rounded-full bg-primary" style={{ width: `${(t / LENGTH) * 100}%` }} />
          </div>
          <span className="w-12 text-right text-[12px] tabular-nums text-muted-foreground">0:{String(Math.floor(t)).padStart(2, "0")}</span>
        </div>
      </div>
    </div>
  );
}
