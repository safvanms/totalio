"use client";

import { useId, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export function Feature({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex gap-3 text-sm">
      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-success/15 text-success">
        <Check className="h-3 w-3" strokeWidth={3} />
      </span>
      <span>{children}</span>
    </li>
  );
}

/** A plan's features: the first few, with "See all" for the rest so cards stay short and even. */
export function FeatureList({ features, visible = 5, className }: { features: readonly string[]; visible?: number; className?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const extra = features.length - visible;
  const shown = open || extra <= 1 ? features : features.slice(0, visible);
  return (
    <div className="mb-8">
      <ul id={id} className={cn("grid gap-3", className)}>
        {shown.map((f) => (
          <Feature key={f}>{f}</Feature>
        ))}
      </ul>
      {extra > 1 && (
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls={id}
          className="mt-4 inline-flex items-center gap-1 rounded-md text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {open ? "Show less" : `See all ${features.length} features`}
          <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
        </button>
      )}
    </div>
  );
}
