import { columnWidths, reportPages, singlePageDocument } from "../report-pages";
import type { ExportTable } from "@/lib/export";

const money = (n: number) => `₹${n}`;
const entries = (n: number): ExportTable => ({
  title: "All entries",
  subtitle: "Period: 01 Dec 2026 – 31 Dec 2026",
  columns: [
    { key: "date", header: "Date" },
    { key: "p", header: "Particulars" },
    { key: "amt", header: "Money out", money: true },
  ],
  rows: Array.from({ length: n }, (_, i) => ({ date: "01 Dec 2026", p: i % 7 ? `Entry ${i}` : "A much longer description that needs more than one line in its column to fit", amt: 100 + i })),
  footer: { p: "Total", amt: 999 },
});

describe("reportPages", () => {
  it("puts the template (logo, period, footer bar) on every page", () => {
    const pages = reportPages([entries(120)], { heading: "Report", period: "01 Dec 2026 – 31 Dec 2026", money });
    expect(pages.length).toBeGreaterThan(2);
    for (const [i, p] of pages.entries()) {
      expect(p).toContain("<header><img");
      expect(p).toContain("01 Dec 2026 - 31 Dec 2026");
      expect(p).toContain("<footer>www.totalio.in</footer>");
      expect(p).toContain(`Page ${i + 1} of ${pages.length}`);
    }
  });

  it("repeats the column headings on continued pages and shows the totals row once, at the end", () => {
    const pages = reportPages([entries(120)], { heading: "Report", money });
    expect(pages.slice(1).every((p) => p.includes("continued") && p.includes("<thead>"))).toBe(true);
    expect(pages.filter((p) => p.includes('class="total"'))).toHaveLength(1);
    expect(pages[pages.length - 1]).toContain('class="total"');
  });

  it("keeps every row (none lost between pages)", () => {
    const pages = reportPages([entries(120)], { heading: "Report", money });
    const rows = pages.join("").match(/<tr>/g)?.length ?? 0;
    // 120 rows + one heading row per page the table appears on
    expect(rows).toBe(120 + pages.length);
  });

  it("lets short tables share a page instead of starting a new one each", () => {
    const small: ExportTable = { title: "Summary", columns: [{ key: "a", header: "Item" }, { key: "b", header: "Amount", money: true }], rows: [{ a: "Income", b: 10 }, { a: "Spent", b: 5 }] };
    expect(reportPages([small, { ...small, title: "Second" }, { ...small, title: "Third" }], { heading: "Report", money })).toHaveLength(1);
  });

  it("escapes text", () => {
    const t: ExportTable = { title: "<b>x</b>", columns: [{ key: "a", header: "A" }], rows: [{ a: "<script>" }] };
    const html = reportPages([t], { heading: "R & D", money }).join("");
    expect(html).not.toContain("<script>");
    expect(html).toContain("R &amp; D");
  });
});

describe("columnWidths", () => {
  it("fills the page width and gives long text the most room", () => {
    const w = columnWidths(entries(20), (c, v) => (v == null ? "" : String(v)));
    expect(Math.round(w.reduce((a, b) => a + b, 0))).toBe(523);
    expect(w[1]).toBeGreaterThan(w[0]);
    expect(w[1]).toBeGreaterThan(w[2]);
  });
});

describe("singlePageDocument", () => {
  it("is one page in the same frame", () => {
    const html = singlePageDocument("Payment receipt", "<p>Paid</p>");
    expect(html.match(/class="page"/g)).toHaveLength(1);
    expect(html).toContain("<footer>www.totalio.in</footer>");
  });
});
