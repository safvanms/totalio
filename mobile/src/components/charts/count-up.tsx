import * as React from "react";
import { AccessibilityInfo } from "react-native";
import { Text } from "~/components/ui";

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

let reduceMotion = false;
void AccessibilityInfo.isReduceMotionEnabled()
  .then((v) => (reduceMotion = v))
  .catch(() => {});

/** A frame longer than this means the app was busy (a screen building): pause the count rather than jump. */
const STALL_MS = 48;
const FRAME_MS = 1000 / 60;

/**
 * The website's useCountUp: animates from 0 (mount) or the previous value (change) to `target`.
 *
 * Smoothness: the clock starts on the first frame actually drawn, and time the app spends busy
 * (a long frame) is not counted, so the number never leaps ahead after a stall. It re-renders only
 * when the shown value (rounded to `decimals`) changes.
 */
export function useCountUp(target: number, duration = 1000, decimals = 0): number {
  const instant = reduceMotion || duration <= 0;
  const [value, setValue] = React.useState(() => (instant ? target : 0));
  const current = React.useRef(value);

  React.useEffect(() => {
    if (!Number.isFinite(target)) return;
    if (instant) {
      current.current = target;
      return;
    }
    const from = current.current;
    if (from === target) return;
    const factor = 10 ** decimals;
    let frame = 0;
    let start = -1;
    let prev = -1;
    let shown = NaN;
    const tick = (now: number) => {
      if (start < 0) start = now;
      else if (now - prev > STALL_MS) start += now - prev - FRAME_MS;
      prev = now;
      const t = Math.min(1, (now - start) / duration);
      const v = t >= 1 ? target : from + (target - from) * easeOutCubic(t);
      current.current = v;
      const next = t >= 1 ? target : Math.round(v * factor) / factor;
      if (next !== shown) {
        shown = next;
        setValue(next);
      }
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration, decimals, instant]);

  return instant ? target : value;
}

/** A number that counts up when it appears and when it changes. Pass Text classes for its look. */
export function CountUp({
  value,
  format = (n) => Math.round(n).toLocaleString(),
  decimals = 0,
  duration,
  className,
  numberOfLines = 1,
  style,
}: {
  value: number;
  format?: (n: number) => string;
  decimals?: number;
  duration?: number;
  className?: string;
  numberOfLines?: number;
  style?: React.ComponentProps<typeof Text>["style"];
}) {
  const shown = useCountUp(value, duration, decimals);
  return (
    <Text accessibilityLabel={format(value)} numberOfLines={numberOfLines} className={className ? `tabular-nums ${className}` : "tabular-nums"} style={style}>
      {format(shown)}
    </Text>
  );
}
