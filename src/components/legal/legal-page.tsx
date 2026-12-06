import type { Metadata } from "next";
import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { LegalDoc, Mail, Section } from "@/components/legal/legal";
import { legalDocuments, sectionNumber, type Block, type LegalDocument, type LegalSlug } from "@/content/legal";
import { plans as getPlans } from "@/lib/server/billing";

/*
 * The one template every policy page uses: the text lives in src/content/legal.ts.
 * Rendered on the server as plain HTML (no client JavaScript).
 */

const docs = () => legalDocuments(getPlans());

/** "Acceptable use" -> "acceptable-use", so footer links can point at a section. */
function sectionId(title: string) {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function legalMetadata(slug: LegalSlug): Metadata {
  const d = docs()[slug];
  return { title: d.title, description: d.description, alternates: { canonical: `/${slug}` } };
}

export function LegalPage({ slug }: { slug: LegalSlug }) {
  const all = docs();
  const doc = all[slug];
  const ctx: Ctx = { doc, all };
  return (
    <LegalDoc title={doc.title} intro={doc.intro.map((b, i) => <BlockView key={i} block={b} ctx={ctx} />)}>
      {doc.sections.map((s, i) => (
        <Section key={i} id={sectionId(s.title)} title={`${i + 1}. ${s.title}`}>
          {s.blocks.map((b, k) => (
            <BlockView key={k} block={b} ctx={ctx} />
          ))}
        </Section>
      ))}
    </LegalDoc>
  );
}

interface Ctx {
  doc: LegalDocument;
  all: Record<LegalSlug, LegalDocument>;
}

function BlockView({ block, ctx }: { block: Block; ctx: Ctx }) {
  if (typeof block === "string") return <p>{inline(block, ctx)}</p>;
  return (
    <ul>
      {block.ul.map((item, i) => (
        <li key={i}>{inline(item, ctx)}</li>
      ))}
    </ul>
  );
}

/** **bold**, [label](href), {email}, {§id} / {§doc.id}. */
const TOKEN = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)]+)\)|\{email\}|\{§([\w.]+)\}/g;

function inline(text: string, ctx: Ctx): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let k = 0;
  for (const m of text.matchAll(TOKEN)) {
    if (m.index! > last) out.push(text.slice(last, m.index));
    const [whole, bold, label, href, ref] = m;
    if (bold !== undefined) out.push(<strong key={k++}>{inline(bold, ctx)}</strong>);
    else if (label !== undefined)
      out.push(
        href.startsWith("/") ? (
          <Link key={k++} href={href}>
            {label}
          </Link>
        ) : (
          <a key={k++} href={href} target="_blank" rel="noopener noreferrer">
            {label}
          </a>
        ),
      );
    else if (whole === "{email}") out.push(<Mail key={k++} />);
    else if (ref !== undefined) {
      const [docSlug, id] = ref.includes(".") ? (ref.split(".") as [LegalSlug, string]) : [null, ref];
      out.push(<Fragment key={k++}>{sectionNumber(docSlug ? ctx.all[docSlug] : ctx.doc, id)}</Fragment>);
    }
    last = m.index! + whole.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
