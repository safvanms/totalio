"use client";

import { useEffect, useId, useRef } from "react";
import { create } from "zustand";
import { cn } from "@/lib/utils";

/*
 * The "money added" animation: the Totalio wallet shrinks away, a ring spins,
 * and a tick draws itself. Shown after money is added to cash or a bank, or
 * moved between accounts. One run is ~5s; the overlay closes once the tick
 * has drawn (or on any tap / key press).
 */

interface SuccessState {
  /** Changes on every show, so the animation restarts even with the same text */
  run: number;
  open: boolean;
  title: string;
  detail?: string;
  show: (title: string, detail?: string) => void;
  hide: () => void;
}

export const useSuccessBurst = create<SuccessState>()((set) => ({
  run: 0,
  open: false,
  title: "",
  show: (title, detail) => set((s) => ({ open: true, title, detail, run: s.run + 1 })),
  hide: () => set({ open: false }),
}));

/** Show the animation from anywhere: `celebrate("₹500 added", "to SBI")`. */
export const celebrate = (title: string, detail?: string) => useSuccessBurst.getState().show(title, detail);

/** Long enough for the tick to finish drawing (78% of the 5s run) and be seen. */
const VISIBLE_MS = 4300;

export function SuccessBurstHost() {
  const { open, run, title, detail, hide } = useSuccessBurst();

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(hide, VISIBLE_MS);
    const onKey = () => hide();
    window.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(t);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, run, hide]);

  if (!open) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      onClick={hide}
      className="fixed inset-0 z-[100] flex animate-fade-in items-center justify-center bg-background/70 p-6 backdrop-blur-sm"
    >
      <div className="flex flex-col items-center text-center">
        <SuccessAnimation key={run} className="h-20 w-20 drop-shadow-[0_12px_28px_rgba(124,58,237,0.4)] sm:h-24 sm:w-24" />
        <p className="mt-4 text-lg font-semibold tracking-tight tabular sm:text-xl">{title}</p>
        {detail && <p className="mt-1 text-sm text-muted-foreground">{detail}</p>}
      </div>
    </div>
  );
}

/** The animated SVG. Restart it by remounting (change its `key`). */
export function SuccessAnimation({ className }: { className?: string }) {
  const ref = useRef<SVGSVGElement>(null);
  const gradientId = `success-bg-${useId().replace(/:/g, "")}`;

  // SMIL timelines start when the document loads; start this one from 0 now.
  useEffect(() => {
    ref.current?.setCurrentTime?.(0);
    ref.current?.unpauseAnimations?.();
  }, []);

  return (
    <svg ref={ref} viewBox="0 0 512 512" className={cn("shrink-0", className)} aria-hidden>
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6A64F2" />
          <stop offset="0.5" stopColor="#8B5CF6" />
          <stop offset="1" stopColor="#7C3AED" />
        </linearGradient>
      </defs>

      <rect width="512" height="512" rx="112" fill={`url(#${gradientId})`} />

      {/* 1. The Totalio wallet (the app logo) shrinks and fades */}
      <g>
        <animate
          attributeName="opacity"
          dur="5s"
          repeatCount="indefinite"
          calcMode="spline"
          keyTimes="0;0.18;0.28;0.9;1"
          values="1;1;0;0;1"
          keySplines="0 0 1 1;0.4 0 1 1;0 0 1 1;0 0 0.2 1"
        />
        <g transform="translate(266 264)">
          <g>
            <animateTransform
              attributeName="transform"
              type="scale"
              dur="5s"
              repeatCount="indefinite"
              calcMode="spline"
              keyTimes="0;0.18;0.28;0.9;1"
              values="1;1;0.55;0.55;1"
              keySplines="0 0 1 1;0.4 0 1 1;0 0 1 1;0 0 0.2 1"
            />
            <image x="-266" y="-264" width="512" height="512" href="/brand/logo-512.png" />
          </g>
        </g>
      </g>

      <g transform="translate(256 256)" fill="none" stroke="#fff" strokeLinecap="round" strokeLinejoin="round">
        {/* 2. Circular loader: spins, then dissolves into the tick */}
        <g opacity="0">
          <animate
            attributeName="opacity"
            dur="5s"
            repeatCount="indefinite"
            calcMode="spline"
            keyTimes="0;0.2;0.3;0.6;0.7;1"
            values="0;0;1;1;0;0"
            keySplines="0 0 1 1;0.3 0 0.3 1;0 0 1 1;0.4 0 0.6 1;0 0 1 1"
          />
          <g>
            <animateTransform
              attributeName="transform"
              type="scale"
              dur="5s"
              repeatCount="indefinite"
              calcMode="spline"
              keyTimes="0;0.2;0.32;0.6;0.7;1"
              values="0.55;0.55;1;1;0.8;0.8"
              keySplines="0 0 1 1;0.2 0.8 0.2 1;0 0 1 1;0.4 0 0.6 1;0 0 1 1"
            />
            <g>
              <animateTransform
                attributeName="transform"
                type="rotate"
                dur="5s"
                repeatCount="indefinite"
                calcMode="spline"
                keyTimes="0;0.2;0.7;1"
                values="0 0 0;0 0 0;720 0 0;720 0 0"
                keySplines="0 0 1 1;0.4 0 0.3 1;0 0 1 1"
              />
              <circle r="96" strokeWidth="20" transform="rotate(-90)" strokeDasharray="1 604">
                <animate
                  attributeName="stroke-dasharray"
                  dur="5s"
                  repeatCount="indefinite"
                  calcMode="spline"
                  keyTimes="0;0.2;0.34;0.46;0.58;0.7;1"
                  values="1 604;1 604;150 454;360 244;200 404;1 604;1 604"
                  keySplines="0 0 1 1;0.4 0 0.2 1;0.4 0 0.6 1;0.4 0 0.6 1;0.5 0 0.5 1;0 0 1 1"
                />
              </circle>
            </g>
          </g>
        </g>

        {/* 3. Tick, draws itself with a small pop */}
        <g>
          <animateTransform
            attributeName="transform"
            type="scale"
            dur="5s"
            repeatCount="indefinite"
            calcMode="spline"
            keyTimes="0;0.64;0.74;0.82;1"
            values="0.8;0.8;1.08;1;1"
            keySplines="0 0 1 1;0.3 0 0.2 1;0.4 0 0.2 1;0 0 1 1"
          />
          <path d="M-66 6 L-18 54 L69 -45" strokeWidth="28" strokeDasharray="204" strokeDashoffset="204" opacity="0">
            <animate
              attributeName="stroke-dashoffset"
              dur="5s"
              repeatCount="indefinite"
              calcMode="spline"
              keyTimes="0;0.64;0.78;1"
              values="204;204;0;0"
              keySplines="0 0 1 1;0.3 0 0.2 1;0 0 1 1"
            />
            <animate attributeName="opacity" dur="5s" repeatCount="indefinite" keyTimes="0;0.64;0.65;0.9;1" values="0;0;1;1;0" />
          </path>
        </g>
      </g>
    </svg>
  );
}
