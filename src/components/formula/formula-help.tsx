"use client";

import { useState } from "react";
import { AlertTriangle, CalendarRange, Hash, Info, Keyboard, Layers, MousePointerClick, RefreshCw, Save, Sigma } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/overlays";
import { cn } from "@/lib/utils";
import { useFormat } from "@/hooks/use-settings";

function Chip({ children, tone = "cat" }: { children: React.ReactNode; tone?: "cat" | "op" | "num" | "calc" }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center rounded-md border px-1.5 font-mono text-[12px] font-semibold leading-none",
        tone === "cat" && "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300",
        tone === "calc" && "border-primary/30 bg-primary/10 text-primary",
        tone === "op" && "border-border bg-muted text-foreground",
        tone === "num" && "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
      )}
    >
      {children}
    </span>
  );
}

function Section({ icon: Icon, title, children }: { icon: React.ComponentType<{ className?: string }>; title: string; children: React.ReactNode }) {
  return (
    <section className="flex gap-3">
      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="text-sm font-semibold">{title}</h3>
        <div className="mt-1 space-y-2 text-sm text-muted-foreground">{children}</div>
      </div>
    </section>
  );
}

/** ⓘ button next to the Formula Builder title, with a "how it works" guide. */
export function FormulaHelpButton() {
  const [open, setOpen] = useState(false);
  // Examples in the user's own currency.
  const { money } = useFormat();
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="How the formula builder works"
        title="How it works"
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Info className="h-[18px] w-[18px]" />
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sigma className="h-5 w-5 text-primary" /> How the formula builder works
            </DialogTitle>
            <DialogDescription>Combine your categories into a calculated category that totals itself.</DialogDescription>
          </DialogHeader>

          <DialogBody className="space-y-5 pb-5">
            {/* Example */}
            <div className="rounded-xl border bg-muted/40 p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Example</p>
              <p className="mt-2 text-sm">
                <span className="font-semibold">All Tickets</span> = Train Tickets + Bus Tickets + Flight Tickets
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <Chip tone="calc">C8</Chip>
                <span className="text-muted-foreground">=</span>
                <Chip>C1</Chip>
                <Chip tone="op">+</Chip>
                <Chip>C2</Chip>
                <Chip tone="op">+</Chip>
                <Chip>C3</Chip>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                If Train is {money(4090)}, Bus {money(1980)} and Flight {money(7040)} this month, All Tickets shows {money(13110)}. Add one more train ticket and it updates by
                itself.
              </p>
            </div>

            <Section icon={MousePointerClick} title="Building a formula">
              <ol className="list-decimal space-y-1 pl-4">
                <li>
                  Pick <span className="font-medium text-foreground">New calculated category</span> at the top, or choose an existing one to edit.
                </li>
                <li>
                  Add categories from the <span className="font-medium text-foreground">Categories</span> list: drag them into the workspace, or tap{" "}
                  <span className="font-medium text-foreground">+</span>.
                </li>
                <li>Put operators between them, and brackets where needed.</li>
                <li>Give it a name, icon and colour, check the live result, then save.</li>
              </ol>
              <p>Click a piece in the workspace to select it. Drag it to move it, or press Delete to remove it.</p>
            </Section>

            <Section icon={Layers} title="Building blocks">
              <div className="grid gap-2 sm:grid-cols-2">
                <p className="flex items-start gap-2">
                  <Chip>C1</Chip>
                  <span>An expense category: its total for the period.</span>
                </p>
                <p className="flex items-start gap-2">
                  <Chip tone="calc">C8</Chip>
                  <span>Another calculated category. Formulas can build on each other.</span>
                </p>
                <p className="flex items-start gap-2">
                  <span className="flex shrink-0 gap-1">
                    <Chip tone="op">+</Chip>
                    <Chip tone="op">−</Chip>
                    <Chip tone="op">×</Chip>
                    <Chip tone="op">÷</Chip>
                  </span>
                  <span>Add, subtract, multiply, divide. × and ÷ are worked out before + and −.</span>
                </p>
                <p className="flex items-start gap-2">
                  <span className="flex shrink-0 gap-1">
                    <Chip tone="op">(</Chip>
                    <Chip tone="op">)</Chip>
                  </span>
                  <span>Brackets group parts so they&apos;re worked out first.</span>
                </p>
                <p className="flex items-start gap-2 sm:col-span-2">
                  <Chip tone="num">1.18</Chip>
                  <span>
                    A fixed number, via the <Hash className="inline h-3.5 w-3.5" /> button. For example, <span className="font-mono">(C1 + C2) × 1.18</span>{" "}
                    adds 18% tax, and <span className="font-mono">C7 ÷ 12</span> gives a monthly share.
                  </span>
                </p>
              </div>
            </Section>

            <Section icon={CalendarRange} title="Totals follow the period you pick">
              <p>
                The result uses only the expenses in the selected period (This Month, This Year, a custom range…). Each category is totalled first, then
                the formula is applied.
              </p>
            </Section>

            <Section icon={RefreshCw} title="Always up to date">
              <p>
                Formulas are saved, not their results. Whenever you add, edit or delete an expense, every calculated category that uses it is worked
                out again, on the dashboard, the Categories page and in Reports.
              </p>
            </Section>

            <Section icon={AlertTriangle} title="Checks that keep it correct">
              <ul className="list-disc space-y-1 pl-4">
                <li>The formula must be complete. A missing bracket, or two operators in a row, is highlighted with a hint.</li>
                <li>
                  A formula can&apos;t refer to itself, directly or through another calculated category (e.g. A uses B and B uses A). The builder
                  blocks these loops.
                </li>
                <li>Dividing by a category that is {money(0)} in the period shows a warning instead of a wrong number.</li>
                <li>A category used in a formula can&apos;t be deleted until you remove it from the formula.</li>
              </ul>
            </Section>

            <Section icon={Save} title="Saving">
              <p>
                <span className="font-medium text-foreground">Save</span> stays disabled until the formula is valid and has a name. Calculated
                categories hold no expenses of their own; they always show the formula&apos;s result.
              </p>
            </Section>

            <Section icon={Keyboard} title="Keyboard shortcuts (in the workspace)">
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-3">
                {[
                  ["+ − * /", "operators (x also multiplies)"],
                  ["( )", "brackets"],
                  ["← →", "move the cursor"],
                  ["Home / End", "jump to start / end"],
                  ["Backspace / Del", "remove a piece"],
                  ["Ctrl+Z / Ctrl+Y", "undo / redo"],
                ].map(([k, d]) => (
                  <p key={k}>
                    <kbd className="rounded border bg-muted px-1 font-mono text-[11px] text-foreground">{k}</kbd> {d}
                  </p>
                ))}
              </div>
            </Section>
          </DialogBody>

          <DialogFooter>
            <Button onClick={() => setOpen(false)}>Got it</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
