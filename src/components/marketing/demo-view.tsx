"use client";

import { useState } from "react";
import Link from "next/link";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ArrowDownLeft, ArrowRight, ArrowUpRight, Banknote, HandCoins, Landmark, Wallet } from "lucide-react";
import { CategoryDonut, PeriodBarChart, TopCategoriesChart } from "@/components/charts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/primitives";
import { StatementDemo } from "@/components/marketing/statement-demo";
import { FALLBACK_SETTINGS } from "@/hooks/use-settings";
import { keys } from "@/hooks/use-data";
import {
  DEMO_BALANCES,
  DEMO_CATEGORIES,
  DEMO_ENTRIES,
  DEMO_INCOME,
  DEMO_LAST_MONTH,
  DEMO_LOANS,
  DEMO_MONTH,
  DEMO_MONTHLY,
  DEMO_RECENT,
  DEMO_SPENT,
} from "@/lib/demo-data";
import { cn } from "@/lib/utils";

const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const pct = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 100) : 0);

/**
 * The public sample dashboard and report. The app's own chart components read
 * their settings through React Query; here a private client is pre-filled with
 * the default settings (₹, Indian dates) so nothing is ever fetched.
 */
export function DemoView() {
  const [client] = useState(() => {
    const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false, enabled: false } } });
    qc.setQueryData(keys.settings, FALLBACK_SETTINGS);
    return qc;
  });
  return (
    <QueryClientProvider client={client}>
      <DemoContent />
    </QueryClientProvider>
  );
}

function DemoContent() {
  const left = DEMO_INCOME - DEMO_SPENT;
  const change = pct(DEMO_SPENT, DEMO_LAST_MONTH);
  const catName = Object.fromEntries(DEMO_CATEGORIES.map((c) => [c.id, c]));
  const tiles = [
    { label: "Money in", value: inr(DEMO_INCOME), note: "Salary", icon: ArrowDownLeft, tone: "text-success" },
    { label: "Spent", value: inr(DEMO_SPENT), note: `${change > 0 ? "+" : ""}${change}% vs November`, icon: ArrowUpRight, tone: "text-rose-500" },
    { label: "Left to spend", value: inr(left), note: `${Math.round((left / DEMO_INCOME) * 100)}% of money in`, icon: Wallet, tone: "text-primary" },
    { label: "Entries", value: String(DEMO_ENTRIES), note: "This month", icon: Banknote, tone: "text-muted-foreground" },
  ];

  return (
    <div className="space-y-10">
      {/* Intro */}
      <div className="rounded-3xl border bg-gradient-to-br from-primary/10 via-card to-card p-6 sm:p-8">
        <p className="inline-flex rounded-full bg-primary/10 px-3 py-1 text-[12.5px] font-semibold text-primary">Sample data · No sign-up needed</p>
        <h1 className="mt-4 text-balance text-[30px] font-[650] leading-tight tracking-[-0.04em] sm:text-[40px]">See Totalio with a sample household</h1>
        <p className="mt-3 max-w-2xl text-[15.5px] leading-relaxed text-muted-foreground">
          This is the real dashboard, charts and monthly report, filled with made-up numbers for {DEMO_MONTH}. Nothing here is stored, and nothing you do is saved.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link href="/signup" className="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-5 text-[15px] font-semibold text-primary-foreground transition hover:brightness-110">
            Start free with your own data <ArrowRight className="h-4 w-4" />
          </Link>
          <a href="#statement" className="inline-flex h-11 items-center rounded-full border bg-card px-5 text-[15px] font-semibold transition hover:bg-muted">
            Watch a statement import
          </a>
        </div>
      </div>

      {/* Dashboard */}
      <section aria-labelledby="demo-dashboard" className="space-y-4">
        <h2 id="demo-dashboard" className="text-[22px] font-[650] tracking-[-0.03em]">
          Dashboard · {DEMO_MONTH}
        </h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {tiles.map((t) => (
            <Card key={t.label} className="p-4">
              <p className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
                <t.icon className={cn("h-4 w-4", t.tone)} /> {t.label}
              </p>
              <p className="mt-1.5 text-[24px] font-semibold tabular-nums tracking-tight">{t.value}</p>
              <p className="text-[12px] text-muted-foreground">{t.note}</p>
            </Card>
          ))}
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Where the money went</CardTitle>
              <CardDescription>Spending by category this month</CardDescription>
            </CardHeader>
            <CardContent>
              <CategoryDonut slices={DEMO_CATEGORIES} total={DEMO_SPENT} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Spending by month</CardTitle>
              <CardDescription>The last six months</CardDescription>
            </CardHeader>
            <CardContent>
              <PeriodBarChart data={DEMO_MONTHLY} name="Spent" />
            </CardContent>
          </Card>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Landmark className="h-5 w-5 text-primary" /> Cash and banks
              </CardTitle>
              <CardDescription>What&apos;s left in each place</CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="space-y-2">
                {DEMO_BALANCES.map((b) => (
                  <li key={b.name} className="flex items-center justify-between rounded-xl border bg-muted/30 px-3 py-2.5 text-[14px]">
                    <span className="flex items-center gap-2">
                      {b.kind === "cash" ? <Banknote className="h-4 w-4 text-success" /> : <Landmark className="h-4 w-4 text-primary" />}
                      {b.name}
                    </span>
                    <span className="font-semibold tabular-nums">{inr(b.balance)}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <HandCoins className="h-5 w-5 text-primary" /> Borrowing &amp; lending
              </CardTitle>
              <CardDescription>Who owes whom, and by when</CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="space-y-2">
                {DEMO_LOANS.map((l) => (
                  <li key={l.who} className="flex items-center justify-between rounded-xl border bg-muted/30 px-3 py-2.5 text-[14px]">
                    <span>
                      <span className="font-medium">{l.who}</span>
                      <span className="block text-[12px] text-muted-foreground">
                        {l.kind === "lent" ? "Owes you" : "You owe"} · due {l.due}
                      </span>
                    </span>
                    <span className={cn("font-semibold tabular-nums", l.kind === "lent" ? "text-success" : "text-rose-500")}>{inr(l.amount)}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Recent expenses</CardTitle>
              <CardDescription>Each one says where it was paid from</CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="divide-y text-[13.5px]">
                {DEMO_RECENT.map((r) => (
                  <li key={r.name} className="flex items-center gap-2.5 py-2">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: catName[r.category]?.color }} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{r.name}</span>
                      <span className="block text-[11.5px] text-muted-foreground">
                        {r.date} · {r.from}
                      </span>
                    </span>
                    <span className="font-semibold tabular-nums">{inr(r.amount)}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Sample monthly report */}
      <section aria-labelledby="demo-report" className="space-y-4">
        <h2 id="demo-report" className="text-[22px] font-[650] tracking-[-0.03em]">
          Sample monthly report
        </h2>
        <Card>
          <CardHeader>
            <CardTitle>Spending report · {DEMO_MONTH}</CardTitle>
            <CardDescription>The same report you can download as PDF, Excel or CSV from your account.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
            <TopCategoriesChart slices={DEMO_CATEGORIES} total={DEMO_SPENT} />
            <div className="overflow-x-auto">
              <table className="w-full text-[13.5px]">
                <caption className="sr-only">Spending by category, {DEMO_MONTH}, compared with November</caption>
                <thead>
                  <tr className="border-b text-left text-[12px] text-muted-foreground">
                    <th className="py-2 font-medium">Category</th>
                    <th className="py-2 text-right font-medium">Entries</th>
                    <th className="py-2 text-right font-medium">Spent</th>
                    <th className="py-2 text-right font-medium">Share</th>
                    <th className="py-2 text-right font-medium">vs Nov</th>
                  </tr>
                </thead>
                <tbody>
                  {DEMO_CATEGORIES.map((c) => {
                    const d = pct(c.total, c.lastMonth);
                    return (
                      <tr key={c.id} className="border-b last:border-0">
                        <td className="py-2">
                          <span className="flex items-center gap-2">
                            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: c.color }} />
                            {c.name}
                          </span>
                        </td>
                        <td className="py-2 text-right tabular-nums">{c.entries}</td>
                        <td className="py-2 text-right font-medium tabular-nums">{inr(c.total)}</td>
                        <td className="py-2 text-right tabular-nums text-muted-foreground">{((c.total / DEMO_SPENT) * 100).toFixed(1)}%</td>
                        <td className="py-2 text-right tabular-nums text-muted-foreground">{d === 0 ? "same" : `${d > 0 ? "+" : ""}${d}%`}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t font-semibold">
                    <td className="py-2">Total</td>
                    <td className="py-2 text-right tabular-nums">{DEMO_ENTRIES}</td>
                    <td className="py-2 text-right tabular-nums">{inr(DEMO_SPENT)}</td>
                    <td className="py-2 text-right">100%</td>
                    <td className="py-2 text-right tabular-nums">{`${change > 0 ? "+" : ""}${change}%`}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </CardContent>
        </Card>
      </section>

      {/* Statement import */}
      <section id="statement" aria-labelledby="demo-statement" className="scroll-mt-24 space-y-4">
        <h2 id="demo-statement" className="text-[22px] font-[650] tracking-[-0.03em]">
          A statement import, in 30 seconds
        </h2>
        <StatementDemo />
      </section>

      <div className="rounded-3xl bg-slate-900 p-6 text-center text-white dark:bg-card sm:p-10">
        <p className="text-[24px] font-[650] tracking-[-0.03em]">Ready to try it with your own money?</p>
        <p className="mt-2 text-[15px] text-white/70 dark:text-muted-foreground">No bank login. No SMS permission. Start free.</p>
        <Link href="/signup" className="mt-5 inline-flex h-11 items-center gap-2 rounded-full bg-white px-6 text-[15px] font-semibold text-slate-900 transition hover:bg-white/90">
          Get started free <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </div>
  );
}
