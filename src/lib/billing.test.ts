import { describe, expect, it } from "vitest";
import { accessPeriod, computeBilling, endingMessage, priceLabel } from "./billing";

const price = { amount: 49900, currency: "INR", label: "₹499" };
const DAY = 86_400_000;
const now = new Date("2026-11-30T12:00:00Z");
const ago = (days: number) => new Date(now.getTime() - days * DAY);
// The real limits (20 days, 20 entries), whatever the testing switch says.
const run = (o: { days: number; entries: number; paidUntil?: Date | null; trialEndedAt?: Date | null }) =>
  computeBilling({ createdAt: ago(o.days), entries: o.entries, paidUntil: o.paidUntil ?? null, trialEndedAt: o.trialEndedAt ?? null, now }, price, { days: 20, entries: 20 });

describe("free plan", () => {
  it("stays free until BOTH 20 days and 20 entries", () => {
    expect(run({ days: 25, entries: 19 }).state).toBe("free");
    expect(run({ days: 19, entries: 80 }).state).toBe("free");
    expect(run({ days: 20, entries: 20 }).state).toBe("locked");
  });
  it("stays ended once ended (deleting entries doesn't restart it)", () => {
    expect(run({ days: 30, entries: 2, trialEndedAt: ago(1) }).state).toBe("locked");
  });
  it("reminds in the last 3 days", () => {
    expect(run({ days: 16, entries: 25 }).endingSoon).toBe(false);
    const s = run({ days: 17, entries: 25 });
    expect(s.endingSoon).toBe(true);
    expect(endingMessage(s)).toBe("Your free plan ends in 3 days. After that, Totalio is ₹499 a year.");
    expect(endingMessage(run({ days: 19.5, entries: 25 }))).toMatch(/ends in 1 day\./);
  });
  it("reminds when only a few entries are left after day 20", () => {
    expect(run({ days: 40, entries: 10 }).endingSoon).toBe(false);
    expect(endingMessage(run({ days: 40, entries: 18 }))).toMatch(/ends after 2 more entries/);
    expect(endingMessage(run({ days: 18, entries: 19 }))).toMatch(/ends in 2 days \(after 1 more entry\)/);
  });
  it("no reminder while far from either limit", () => {
    expect(run({ days: 18, entries: 5 }).endingSoon).toBe(false);
  });
});

describe("paid plan", () => {
  it("unlocks until the paid date, then locks again", () => {
    const paid = run({ days: 60, entries: 50, paidUntil: new Date(now.getTime() + 100 * DAY), trialEndedAt: ago(30) });
    expect(paid.state).toBe("paid");
    expect(paid.canPay).toBe(false);
    const expired = run({ days: 400, entries: 50, paidUntil: ago(1), trialEndedAt: ago(380) });
    expect(expired.state).toBe("locked");
    expect(expired.expired).toBe(true);
  });
  it("reminds in the last 3 days; renewing opens once the plan has ended", () => {
    const s = run({ days: 380, entries: 50, paidUntil: new Date(now.getTime() + 2 * DAY) });
    expect(s.endingSoon).toBe(true);
    expect(s.canPay).toBe(false);
    expect(run({ days: 380, entries: 50, paidUntil: ago(1) }).canPay).toBe(true);
    expect(endingMessage(s)).toMatch(/ends in 2 days/);
  });
});

it("formats prices", () => {
  expect(priceLabel(49900, "INR")).toBe("₹499");
  expect(priceLabel(49950, "INR")).toBe("₹499.50");
});

describe("access periods", () => {
  const day = (iso: string) => new Date(`${iso}T12:00:00Z`);
  const ymd = (d: Date) => d.toISOString().slice(0, 10);

  it("a first payment runs 12 months from today", () => {
    const p = accessPeriod(null, day("2026-12-04"), 12, false);
    expect([ymd(p.start), ymd(p.end), ymd(p.paidUntil)]).toEqual(["2026-12-04", "2027-12-04", "2027-12-04"]);
  });
  it("renewing early stacks after the current end", () => {
    const p = accessPeriod(day("2027-01-10"), day("2027-01-08"), 12, false);
    expect([ymd(p.start), ymd(p.end)]).toEqual(["2027-01-10", "2028-01-10"]);
  });
  it("upgrading to Business gives a fresh 12 months from the upgrade day", () => {
    const p = accessPeriod(day("2027-02-01"), day("2026-12-04"), 12, true);
    expect([ymd(p.start), ymd(p.end), ymd(p.paidUntil)]).toEqual(["2026-12-04", "2027-12-04", "2027-12-04"]);
  });
  it("an upgrade never shortens access already paid for", () => {
    const p = accessPeriod(day("2028-06-01"), day("2026-12-04"), 12, true);
    expect([ymd(p.end), ymd(p.paidUntil)]).toEqual(["2027-12-04", "2028-06-01"]);
  });
});
