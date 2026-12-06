import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SEO_PAGES, type SeoPage } from "@/lib/seo-pages";
import { SITE } from "@/lib/site";
import { cn } from "@/lib/utils";

export function seoMetadata(page: SeoPage): Metadata {
  return {
    title: { absolute: page.title },
    description: page.description,
    alternates: { canonical: page.path },
    openGraph: { type: "article", siteName: SITE.name, locale: "en_IN", url: page.path, title: page.title, description: page.description },
    twitter: { card: "summary_large_image", title: page.title, description: page.description },
  };
}

function structuredData(page: SeoPage) {
  const url = `${SITE.url}${page.path}`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": url,
        url,
        name: page.title,
        description: page.description,
        inLanguage: "en-IN",
        isPartOf: { "@id": `${SITE.url}/#website` },
        about: { "@type": "SoftwareApplication", name: SITE.name, applicationCategory: "FinanceApplication", url: SITE.url },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: SITE.name, item: SITE.url },
          { "@type": "ListItem", position: 2, name: page.name, item: url },
        ],
      },
      {
        "@type": "FAQPage",
        mainEntity: page.faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
      },
    ],
  };
}

/** A topic page for search: heading, intro, sections, FAQ, a sign-up call and links to the other topics. */
export function SeoArticle({ page }: { page: SeoPage }) {
  const others = SEO_PAGES.filter((p) => p.path !== page.path);
  return (
    <article className="mx-auto max-w-3xl">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData(page)).replace(/</g, "\\u003c") }}
      />
      <nav aria-label="Breadcrumb" className="text-xs text-muted-foreground">
        <Link href="/" className="hover:text-foreground hover:underline">
          {SITE.name}
        </Link>
        <span className="mx-1.5">/</span>
        <span>{page.name}</span>
      </nav>
      <h1 className="mt-3 text-balance text-3xl font-semibold tracking-tight sm:text-4xl">{page.h1}</h1>
      <div className="mt-5 space-y-4 text-base leading-7 text-foreground/90 sm:text-lg sm:leading-8">
        {page.intro.map((t) => (
          <p key={t}>{t}</p>
        ))}
      </div>
      <div className="mt-7 flex flex-wrap gap-3">
        <Button asChild size="lg">
          <Link href="/signup">
            Get started free <ArrowRight />
          </Link>
        </Button>
        <Button asChild size="lg" variant="outline">
          <Link href="/pricing">See pricing</Link>
        </Button>
      </div>

      <div className="mt-12 space-y-10">
        {page.sections.map((s) => (
          <section key={s.h}>
            <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">{s.h}</h2>
            <div className="mt-3 space-y-3 text-[15px] leading-7 text-foreground/85">
              {s.list && (
                <ul className="space-y-2">
                  {s.list.map((li) => (
                    <li key={li} className="flex gap-2.5">
                      <Check className="mt-1 h-4 w-4 shrink-0 text-primary" />
                      <span>{li}</span>
                    </li>
                  ))}
                </ul>
              )}
              {s.p?.map((t) => (
                <p key={t}>{t}</p>
              ))}
            </div>
          </section>
        ))}

        <section aria-labelledby="faq">
          <h2 id="faq" className="text-xl font-semibold tracking-tight sm:text-2xl">
            Frequently asked questions
          </h2>
          <div className="mt-4 divide-y rounded-2xl border bg-card">
            {page.faq.map((f) => (
              <details key={f.q} className="group px-5 py-4">
                <summary className="cursor-pointer list-none font-medium marker:hidden">{f.q}</summary>
                <p className="mt-2 text-[15px] leading-7 text-muted-foreground">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="rounded-[1.5rem] bg-gradient-to-br from-indigo-700 via-violet-600 to-fuchsia-600 px-6 py-10 text-center text-white shadow-xl shadow-violet-600/25">
          <h2 className="text-balance text-2xl font-semibold tracking-tight">Take charge of your money today</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-white/85">Create your account in under a minute and start tracking.</p>
          <Button asChild size="lg" className="mt-6 bg-white text-violet-700 shadow-lg hover:bg-white/90">
            <Link href="/signup">
              Create your free account <ArrowRight />
            </Link>
          </Button>
        </section>

        <nav aria-label="Related" className="text-sm">
          <p className="font-medium">Also see</p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {others.map((o) => (
              <li key={o.path}>
                <Link href={o.path} className="inline-flex rounded-full border px-3 py-1.5 text-muted-foreground hover:border-primary/40 hover:text-foreground">
                  {o.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </article>
  );
}

/** Footer row of links to the topic pages, so search engines and people can find them. */
export function TopicLinks({ className }: { className?: string }) {
  return (
    <nav aria-label="Topics" className={cn("flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs", className)}>
      {SEO_PAGES.map((p) => (
        <Link key={p.path} href={p.path} className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
          {p.name}
        </Link>
      ))}
    </nav>
  );
}
