import { kv } from "../storage";

describe("kv.clearExcept", () => {
  it("keeps listed keys and their dotted children, removes the rest", () => {
    kv.set("prefs", "1");
    kv.set("prefs.theme", "dark");
    kv.set("prefsX", "gone");
    kv.set("queryCache", "gone");
    kv.clearExcept(["prefs"]);
    expect(kv.get("prefs")).toBe("1");
    expect(kv.get("prefs.theme")).toBe("dark");
    expect(kv.get("prefsX")).toBeNull();
    expect(kv.get("queryCache")).toBeNull();
  });

  it("falls back on bad JSON", () => {
    kv.set("bad", "{");
    expect(kv.getJSON("bad", 7)).toBe(7);
  });
});
