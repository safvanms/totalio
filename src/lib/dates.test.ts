import { describe, expect, it } from "vitest";
import { PRESET_LABELS, rangeForPreset, retentionCutoffKey } from "./dates";

describe("retention cutoff (13 months: this month + the 12 before)", () => {
  it("is the first day of the month 12 months back", () => {
    expect(retentionCutoffKey(new Date(2026, 10, 30))).toBe("2025-11-01");
    expect(retentionCutoffKey(new Date(2026, 0, 1))).toBe("2025-01-01");
    expect(retentionCutoffKey(new Date(2024, 1, 29))).toBe("2023-02-01");
  });
});

describe("Last Month preset", () => {
  it("covers the whole previous calendar month", () => {
    expect(rangeForPreset("prev_month", 1, new Date(2026, 10, 30))).toEqual({ from: "2026-10-01", to: "2026-10-31" });
    expect(rangeForPreset("prev_month", 1, new Date(2026, 0, 15))).toEqual({ from: "2025-12-01", to: "2025-12-31" });
    expect(rangeForPreset("prev_month", 1, new Date(2024, 2, 31))).toEqual({ from: "2024-02-01", to: "2024-02-29" });
    expect(PRESET_LABELS.prev_month).toBe("Last Month");
  });
});
