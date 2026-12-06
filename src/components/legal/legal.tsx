import Link from "next/link";
import { LEGAL_LINKS, SITE } from "@/lib/site";
import { cn } from "@/lib/utils";

/** Row of links to the public policy pages (footers, sign-in pages, payment screen). */
/** A row of footer links split by thin dividers: "Contact Us | Security | Privacy Policy". */
// Dividers only on wide screens, where each row fits on one line; narrower rows wrap, and a divider would start a line.
export const FOOTER_ROW = "flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs lg:gap-x-0 lg:text-[13px]";
export const FOOTER_LINK = "leading-none text-muted-foreground underline-offset-4 hover:text-foreground hover:underline lg:border-l lg:px-3 lg:first:border-l-0";

export function LegalLinks({ className, linkClassName }: { className?: string; linkClassName?: string }) {
  return (
    <nav aria-label="Policies" className={cn(FOOTER_ROW, className)}>
      {LEGAL_LINKS.map((l) => (
        <Link key={l.href} href={l.href} className={cn(FOOTER_LINK, linkClassName)}>
          {l.label}
        </Link>
      ))}
    </nav>
  );
}

/** A policy document: title, "last updated", then sections. */
export function LegalDoc({ title, intro, children }: { title: string; intro?: React.ReactNode; children: React.ReactNode }) {
  return (
    <article className="mx-auto max-w-3xl">
      <h1 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">Last updated: {SITE.updated}</p>
      {intro && <div className="mt-6 text-[15px] leading-7 text-foreground/90">{intro}</div>}
      <div className="mt-8 space-y-8">{children}</div>
    </article>
  );
}

export function Section({ id, title, children }: { id?: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24">
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      <div className="mt-2.5 space-y-3 text-[15px] leading-7 text-foreground/85 [&_a]:font-medium [&_a]:text-primary [&_a]:underline-offset-4 hover:[&_a]:underline [&_li]:pl-1 [&_strong]:text-foreground [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5">
        {children}
      </div>
    </section>
  );
}

export function Mail() {
  return <a href={`mailto:${SITE.email}`}>{SITE.email}</a>;
}
