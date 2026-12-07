import type { LucideIcon } from "lucide-react";
import { CheckCircle2 } from "lucide-react";
import { Card } from "@/components/ui/primitives";

/**
 * The card for "it's done" pages (all data deleted, account deleted): one gradient icon badge,
 * a heading, a line under it, a ticked list of what happened, then the page's own buttons.
 */
export function OutcomeCard({ icon: Icon, title, description, done, children }: { icon: LucideIcon; title: string; description: React.ReactNode; done: string[]; children?: React.ReactNode }) {
  return (
    <Card className="relative w-full overflow-hidden p-6 text-center sm:p-8">
      <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-primary/10 blur-3xl" aria-hidden />
      <div className="relative">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 via-violet-500 to-violet-600 text-white shadow-glow animate-pop-in">
          <Icon className="h-7 w-7" aria-hidden />
        </div>
        <h1 className="mt-6 text-balance text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
        <p className="mt-2 text-balance text-muted-foreground">{description}</p>
        <ul className="mt-6 space-y-2 rounded-2xl bg-muted/50 p-4 text-left text-sm">
          {done.map((t) => (
            <li key={t} className="flex gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
              <span>{t}</span>
            </li>
          ))}
        </ul>
        {children}
      </div>
    </Card>
  );
}
