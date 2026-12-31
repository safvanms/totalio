import { clearWidgets, getWidgetPrefs, setWidgetPrefs, showOnWidget } from "..";
import { signedOutCard } from "../cards";

describe("widgets on a build without them (old binary, over-the-air update)", () => {
  it("do nothing instead of crashing", () => {
    expect(() => showOnWidget("balance", signedOutCard("Total balance", "totalio:///cash"))).not.toThrow();
    expect(() => clearWidgets()).not.toThrow();
  });
  it("still remember the hide-amounts setting", () => {
    expect(getWidgetPrefs().hideAmounts).toBe(false);
    setWidgetPrefs({ hideAmounts: true });
    expect(getWidgetPrefs().hideAmounts).toBe(true);
  });
});
