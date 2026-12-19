import { describe, expect, it } from "vitest";
import { ICON_NAMES } from "@/lib/constants";
import { suggestIcons } from "@/lib/icon-match";

describe("suggestIcons", () => {
  it("puts the shopping icons first for 'Shopping'", () => {
    const s = suggestIcons("Shopping", ICON_NAMES);
    expect(s.slice(0, 2).sort()).toEqual(["shopping-bag", "shopping-cart"]);
    expect(s).toContain("store");
  });

  it("matches everyday words and plurals", () => {
    expect(suggestIcons("Petrol", ICON_NAMES)[0]).toBe("fuel");
    expect(suggestIcons("Groceries", ICON_NAMES)[0]).toBe("shopping-cart");
    expect(suggestIcons("Medicines", ICON_NAMES)[0]).toBe("pill");
    expect(suggestIcons("School fees", ICON_NAMES)).toContain("school");
  });

  it("starts suggesting while a word is being typed", () => {
    expect(suggestIcons("shop", ICON_NAMES)).toContain("shopping-cart");
  });

  it("suggests nothing for an empty or unknown name, and only real icons", () => {
    expect(suggestIcons("", ICON_NAMES)).toEqual([]);
    expect(suggestIcons("zzqx", ICON_NAMES)).toEqual([]);
    expect(suggestIcons("shopping", ["store"])).toEqual(["store"]);
    expect(suggestIcons("food", ICON_NAMES).length).toBeLessThanOrEqual(8);
  });
});
