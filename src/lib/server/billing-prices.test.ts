import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("./db", () => ({ prisma: {} }));
import { isFirstSubscription, planById, plans } from "./billing";

const rupees = (id: string, first?: boolean) => (planById(id, { all: true, first })?.amount ?? 0) / 100;

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("first-subscription and later prices", () => {
  it("General is 199 the first time, 499 after; Business 499, then 999", () => {
    expect([rupees("yearly"), rupees("yearly", false)]).toEqual([199, 499]);
    expect([rupees("business"), rupees("business", false)]).toEqual([499, 999]);
  });

  it("each offer says which price it is and carries the later one", () => {
    const g = planById("yearly", { all: true })!;
    expect(g).toMatchObject({ first: true, label: "₹199", laterAmount: 49900, laterLabel: "₹499", perPeriod: "₹199 / year" });
    expect(planById("yearly", { all: true, first: false })).toMatchObject({ first: false, amount: 49900, label: "₹499" });
  });

  it("the environment can change both prices, and the first price never goes above the later one", () => {
    vi.stubEnv("BILLING_PRICE_INR", "99");
    vi.stubEnv("PLAN_YEARLY_RENEWAL_INR", "299");
    expect([rupees("yearly"), rupees("yearly", false)]).toEqual([99, 299]);
    vi.stubEnv("BILLING_PRICE_INR", "999");
    expect(rupees("yearly")).toBe(299);
  });

  it("Business is listed only when on sale", () => {
    vi.stubEnv("BUSINESS_PLAN_ENABLED", "0");
    expect(plans().map((p) => p.id)).toEqual(["yearly"]);
    vi.stubEnv("BUSINESS_PLAN_ENABLED", "1");
    expect(plans({ first: false }).map((p) => [p.id, p.amount])).toEqual([
      ["yearly", 49900],
      ["business", 99900],
    ]);
  });
});

describe("who counts as a first subscription", () => {
  it("anyone who has never paid online, including people given a plan by the admin", () => {
    expect(isFirstSubscription([])).toBe(true);
    expect(isFirstSubscription([{ provider: "admin", amount: 0 }])).toBe(true);
    expect(isFirstSubscription([{ provider: "razorpay", amount: 19900 }])).toBe(false);
  });
});
