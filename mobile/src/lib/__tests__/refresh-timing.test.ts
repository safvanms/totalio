/* When the phone fetches everything again: after 30+ minutes away, or if the clock moved back. */
jest.mock("react-native", () => ({ AppState: { addEventListener: jest.fn() }, Platform: { OS: "ios" } }));
jest.mock("@react-native-community/netinfo", () => ({ addEventListener: jest.fn() }));
jest.mock("expo-background-task", () => ({}));
jest.mock("expo-task-manager", () => ({ defineTask: jest.fn(), isTaskRegisteredAsync: jest.fn() }));
jest.mock("../api", () => ({ setApiToken: jest.fn(), getApiToken: jest.fn() }));
jest.mock("../outbox", () => ({ flushOutbox: jest.fn(), pendingCount: jest.fn(() => 0) }));
jest.mock("../events", () => ({ on: jest.fn(() => () => {}) }));
jest.mock("../query-client", () => ({ queryClient: {}, refreshEverything: jest.fn() }));
jest.mock("../storage", () => ({ kv: { get: jest.fn(), set: jest.fn() }, KEYS: {}, secure: {} }));
jest.mock("~/features/emis/emi-notifications", () => ({ rescheduleEmiReminders: jest.fn() }));
jest.mock("~/features/reminders/money-reminders", () => ({ rescheduleMoneyReminders: jest.fn() }));
jest.mock("~/widgets/from-data", () => ({ updateWidgetsFromCache: jest.fn(), widgetRanges: jest.fn() }));

import { awayLongEnough, AWAY_REFRESH_MS, refreshDue } from "../sync";

describe("refresh timing", () => {
  const t0 = 1_800_000_000_000;
  it("fetches everything after 30 minutes away, not before", () => {
    expect(awayLongEnough(t0, t0 + AWAY_REFRESH_MS - 1)).toBe(false);
    expect(awayLongEnough(t0, t0 + AWAY_REFRESH_MS)).toBe(true);
    expect(awayLongEnough(t0, t0 + 5 * 3_600_000)).toBe(true);
  });
  it("does not refresh when the app never went to the background, and does when the clock moved back", () => {
    expect(awayLongEnough(0, t0)).toBe(false);
    expect(awayLongEnough(t0, t0 - 60_000)).toBe(true);
  });
  it("keeps the 2-hour background refresh rule", () => {
    expect(refreshDue(0, t0)).toBe(true);
    expect(refreshDue(t0, t0 + 60_000)).toBe(false);
  });
});
