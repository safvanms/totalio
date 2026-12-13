import * as React from "react";
import { AccessibilityInfo } from "react-native";
import { Text } from "~/components/ui";

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

let reduceMotion = false;
void AccessibilityInfo.isReduceMotionEnabled()
  .then((v) => (reduceMotion = v))
  .catch(() => {});

/** The website's useCountUp: animates from 0 (mount) or the previous value (change) to `target`. */
export function useCountUp(target: number, duration = 900): number {
  const [value, setValue] = React.useState(() => (reduceMotion ? target : 0));
  const from = React.useRef(value);
  const current = React.useRef(value);

  React.useEffect(() => {
    if (!Number.isFinite(target)) return;
    if (reduceMotion || duration <= 0) {
      current.current = target;
      setValue(target);
      return;
    }
    from.current = current.current;
    const start = Date.now();
    let frame = 0;
    const tick = () => {
      const t = Math.min(1, (Date.now() - start) / duration);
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
  const v = useCountUp(value, duration);
  const factor = 10 ** decimals;
  const shown = v === value ? value : Math.round(v * factor) / factor;
  return (
    <Text accessibilityLabel={format(value)} numberOfLines={numberOfLines} className={className ? `tabular-nums ${className}` : "tabular-nums"} style={style}>
      {format(shown)}
    </Text>
  );
}
