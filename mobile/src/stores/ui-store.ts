import { create } from "zustand";
import type { RangePreset } from "@/lib/types";

/* The website's ui-store: date range per page scope, kept while the app runs; a new launch starts from Settings' default. */
export interface RangeState {
  preset: RangePreset;
  from: string | null;
  to: string | null;
}

interface UiState {
  ranges: Record<string, RangeState>;
  setRange: (scope: string, r: RangeState) => void;
  resetRanges: () => void;
  /** Tab bar tucked away while scrolling down (as on the website's phone layout) */
  compactBar: boolean;
  setCompactBar: (v: boolean) => void;
  /** Height of the banners (plan, offline, notice…) pinned above the tab pages; 0 when none shows */
  topBanners: number;
  setTopBanners: (h: number) => void;
}

export const useUiStore = create<UiState>()((set) => ({
  ranges: {},
  setRange: (scope, r) => set((s) => ({ ranges: { ...s.ranges, [scope]: r } })),
  resetRanges: () => set({ ranges: {} }),
  compactBar: false,
  setCompactBar: (v) => set((s) => (s.compactBar === v ? s : { compactBar: v })),
  topBanners: 0,
  setTopBanners: (h) => set((s) => (Math.abs(s.topBanners - h) < 0.5 ? s : { topBanners: h })),
}));
