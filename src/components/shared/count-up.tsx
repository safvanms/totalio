"use client";

import { useEffect, useRef, useState } from "react";

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Animates a number from 0 (on mount) or from its previous value (on change)
 * to `target`. Returns the in-between value to render.
 */
export function useCountUp(target: number, duration = 900): number {
  const [value, setValue] = useState(() => (prefersReducedMotion() ? target : 0));
  const from = useRef(value);
  const current = useRef(value);

  useEffect(() => {
    if (!Number.isFinite(target)) return;
    if (prefersReducedMotion() || duration <= 0) {
      current.current = target;
      setValue(target);
      return;
    }
    from.current = current.current;
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const v = t >= 1 ? target : from.current + (target - from.current) * easeOutCubic(t);
      current.current = v;
      setValue(v);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);

  return value;
}

/**
 * A number that counts up when it first appears and when it changes.
 * `format` renders it (e.g. currency); `decimals` controls rounding while
 * animating so whole counts never show fractions.
 */
export function CountUp({
  value,
  format = (n) => Math.round(n).toLocaleString(),
  decimals = 0,
  duration,
}: {
  value: number;
  format?: (n: number) => string;
  decimals?: number;
  duration?: number;
}) {
  const v = useCountUp(value, duration);
  const factor = 10 ** decimals;
  const shown = v === value ? value : Math.round(v * factor) / factor;
  return (
    <span className="tabular" aria-label={format(value)}>
      <span aria-hidden>{format(shown)}</span>
    </span>
  );
}
