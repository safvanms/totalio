import { periodWords } from "../period";

const r = (from: string | null, to: string | null) => ({ from, to });

describe("periodWords", () => {
  it("names the preset ranges", () => {
    expect(periodWords({ preset: "today", from: null, to: null }, r("2027-01-05", "2027-01-05"))).toBe("today");
    expect(periodWords({ preset: "week", from: null, to: null }, r("2027-01-04", "2027-01-10"))).toBe("this week");
    expect(periodWords({ preset: "month", from: null, to: null }, r("2027-01-01", "2027-01-31"))).toBe("this month");
    expect(periodWords({ preset: "prev_month", from: null, to: null }, r("2026-12-01", "2026-12-31"))).toBe("last month");
    expect(periodWords({ preset: "year", from: null, to: null }, r("2027-01-01", "2027-12-31"))).toBe("this year");
    expect(periodWords({ preset: "all", from: null, to: null }, r(null, null))).toBe("yet");
  });

  it("spells out a custom range", () => {
    const custom = (from: string | null, to: string | null) => periodWords({ preset: "custom", from, to }, r(from, to));
    expect(custom("2027-01-05", "2027-01-05")).toBe("on 05 Jan 2027");
    expect(custom("2027-01-01", "2027-01-05")).toBe("between 01 Jan 2027 and 05 Jan 2027");
    expect(custom("2027-01-01", null)).toBe("since 01 Jan 2027");
    expect(custom(null, "2027-01-05")).toBe("until 05 Jan 2027");
  });
});
