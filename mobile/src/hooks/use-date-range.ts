import { useMemo } from "react";
import { useUiStore, type RangeState } from "~/stores/ui-store";
import { useSettings } from "./use-settings";
import { rangeForPreset } from "@/lib/dates";
import type { DateRange } from "@/lib/types";

/** Same as the website's: date range per page scope, defaulting to Settings → dashboard default range. */
export function useDateRange(scope: string) {
  const settings = useSettings();
  const stored = useUiStore((s) => s.ranges[scope]);
  const setRange = useUiStore((s) => s.setRange);
  const state: RangeState = stored ?? { preset: settings.dashboard.defaultRange, from: null, to: null };
  const range: DateRange = useMemo(
    () => (state.preset === "custom" ? { from: state.from, to: state.to } : rangeForPreset(state.preset, settings.dashboard.weekStartsOn)),
    [state.preset, state.from, state.to, settings.dashboard.weekStartsOn],
  );
  return { state, range, setState: (r: RangeState) => setRange(scope, r) };
}
