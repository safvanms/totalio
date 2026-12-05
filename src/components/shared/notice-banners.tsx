"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Info, PartyPopper, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { noticeBackground, noticeStops, textOn, type NoticeTone, type PublicNotice } from "@/lib/notices";

/*
 * Messages from the admin (festival wishes, news, maintenance). Each can be
 * closed; that's remembered in this browser until the admin edits it.
 * Shown only after the page has loaded, so a closed message never flashes.
 */

const STORE = "totalio-notices-closed";

function readClosed(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(STORE) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

const TONE: Record<NoticeTone, { icon: typeof Info; bar: string; card: string; close: string }> = {
  festival: {
    icon: PartyPopper,
    bar: "bg-gradient-to-r from-violet-700 via-fuchsia-600 to-amber-500 text-white",
    card: "border-fuchsia-500/30 bg-gradient-to-br from-violet-500/10 via-fuchsia-500/10 to-amber-400/15 text-foreground",
    close: "hover:bg-white/20 focus-visible:ring-white",
  },
  info: {
    icon: Info,
    bar: "bg-sky-700 text-white",
    card: "border-sky-500/30 bg-sky-500/10 text-foreground",
    close: "hover:bg-white/20 focus-visible:ring-white",
  },
  important: {
    icon: AlertTriangle,
    bar: "bg-amber-400 text-amber-950",
    card: "border-amber-500/40 bg-amber-500/10 text-foreground",
    close: "hover:bg-amber-950/10 focus-visible:ring-amber-950",
  },
};

/** Turns web addresses in the message into links. */
function Linked({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s]+[^\s.,;:!?)])/g);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 ? (
          <a key={i} href={p} target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-2">
            {p.replace(/^https?:\/\//, "")}
          </a>
        ) : (
          p
        ),
      )}
    </>
  );
}

export function NoticeBanners({ notices, variant = "bar", className }: { notices: PublicNotice[]; variant?: "bar" | "card"; className?: string }) {
  const [closed, setClosed] = useState<string[] | null>(null);
  /** Being closed right now (folding away) */
  const [leaving, setLeaving] = useState<string[]>([]);
  useEffect(() => setClosed(readClosed()), []);
  if (!closed || notices.length === 0) return null;
  const shown = notices.filter((n) => !closed.includes(n.version));
  if (shown.length === 0) return null;

  const close = (n: PublicNotice) => {
    // Remembered straight away; removed from the page once the fold-away has played.
    const next = [...closed.filter((v) => notices.some((x) => x.version === v)), n.version]; // only versions still shown, so the list never grows
    try {
      localStorage.setItem(STORE, JSON.stringify(next));
    } catch {
      /* private mode */
    }
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return setClosed(next);
    setLeaving((l) => [...l, n.version]);
    window.setTimeout(() => {
      setClosed((c) => [...(c ?? []), n.version]);
      setLeaving((l) => l.filter((v) => v !== n.version));
    }, 320);
  };

  return (
    <div className={className}>
      {shown.map((n, i) => {
        const out = leaving.includes(n.version);
        return (
          // Grid rows 1fr → 0fr folds the height smoothly while it fades and slides up.
          <div
            key={n.id}
            aria-hidden={out || undefined}
            className={cn(
              "grid transition-[grid-template-rows,opacity,transform,margin] duration-300 ease-out motion-reduce:transition-none",
              out ? "-translate-y-1 grid-rows-[0fr] opacity-0" : "grid-rows-[1fr] opacity-100",
              variant === "card" && i > 0 && (out ? "mt-0" : "mt-2"),
            )}
          >
            <div className="min-h-0 overflow-hidden">
              <NoticeItem notice={n} variant={variant} onClose={() => !out && close(n)} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

const CARD_ICON: Record<NoticeTone, string> = {
  festival: "text-fuchsia-600 dark:text-fuchsia-400",
  info: "text-sky-600 dark:text-sky-400",
  important: "text-amber-600 dark:text-amber-400",
};

/** One message, as a full-width bar (app, home page) or a card (sign-in pages). Also the admin preview. */
export function NoticeItem({
  notice: n,
  variant = "bar",
  onClose,
  className,
}: {
  notice: Pick<PublicNotice, "title" | "message" | "tone"> & { color?: string | null };
  variant?: "bar" | "card";
  onClose?: () => void;
  className?: string;
}) {
  const t = TONE[n.tone] ?? TONE.info;
  const Icon = t.icon;
  const stops = noticeStops(n.color);
  const custom = stops?.[0] ?? null;
  // A chosen colour or gradient: solid with readable text on the bar; a light tint with a coloured edge on cards.
  const style: React.CSSProperties | undefined = stops
    ? variant === "bar"
      ? { background: noticeBackground(stops), color: textOn(...stops) }
      : { background: noticeBackground(stops, "1f"), borderColor: `${stops[0]}80` }
    : undefined;
  return (
    <div
      role={n.tone === "important" ? "alert" : "status"}
      style={style}
      className={cn(
        "flex animate-fade-in items-start gap-2.5 text-[13px] leading-snug",
        variant === "bar" ? cn("items-center px-4 py-2.5 sm:px-6 lg:px-8", t.bar) : cn("rounded-xl border px-3.5 py-3 text-sm", t.card),
        className,
      )}
    >
      <Icon className={cn("mt-px h-4 w-4 shrink-0", variant === "card" && !custom && CARD_ICON[n.tone])} style={variant === "card" && custom ? { color: custom } : undefined} />
      {variant === "bar" ? (
        // Phones: title on top, message under it, both centred. Wider screens: one line, "Title · message".
        <p className="flex min-w-0 flex-1 flex-col items-center gap-0.5 text-center sm:flex-row sm:justify-center sm:gap-x-1.5 sm:gap-y-0">
          {n.title && <strong className="break-words font-semibold sm:max-w-[45%] sm:shrink-0">{n.title}</strong>}
          {n.title && (
            <span aria-hidden className="hidden shrink-0 opacity-60 sm:inline">
              ·
            </span>
          )}
          <span className="min-w-0 whitespace-pre-line break-words">
            <Linked text={n.message} />
          </span>
        </p>
      ) : (
        <p className="min-w-0 flex-1 whitespace-pre-line break-words">
          {n.title && <strong className="font-semibold">{n.title}</strong>}
          {n.title && <span aria-hidden className="mx-1.5 opacity-60">·</span>}
          <Linked text={n.message} />
        </p>
      )}
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Close this message"
          className={cn("-m-1 shrink-0 rounded-md p-1 opacity-80 transition hover:opacity-100 focus-visible:outline-none focus-visible:ring-2", variant === "bar" ? t.close : "hover:bg-foreground/10 focus-visible:ring-ring")}
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
