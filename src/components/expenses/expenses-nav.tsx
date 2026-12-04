"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { History, LayoutList } from "lucide-react";
import { cn } from "@/lib/utils";
import { useTerms } from "@/hooks/use-terms";

const TABS = [
  { href: "/expenses", label: "By category", business: "By ledger", icon: LayoutList },
  { href: "/expenses/history", label: "History", icon: History },
];

/** "By category | History" tabs: full width on phones, compact from sm up. */
export function ExpensesNav({ className }: { className?: string }) {
  const pathname = usePathname();
  const t = useTerms();
  return (
    <nav
      aria-label="Expense views"
      className={cn("flex h-10 w-full items-center gap-0.5 rounded-lg bg-muted p-1 sm:inline-flex sm:h-9 sm:w-auto sm:max-w-full sm:self-start", className)}
    >
      {TABS.map(({ href, label: generalLabel, business, icon: Icon }) => {
        const label = t.business && business ? business : generalLabel;
        const active = pathname === href;
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex h-full flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 text-[13px] font-medium text-muted-foreground transition-all hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-none",
              active && "bg-card text-foreground shadow-sm",
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
