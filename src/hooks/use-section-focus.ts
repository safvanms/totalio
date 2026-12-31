"use client";

import { useEffect, useState } from "react";

const EVENT = "totalio:section";

/**
 * Bring a section into view from a link to the page you're already on. Next doesn't fire `hashchange`
 * for its own links, so the menu links call this as well as navigating.
 */
export function focusSection(id: string) {
  window.setTimeout(() => window.dispatchEvent(new CustomEvent(EVENT, { detail: id })), 60);
}

/**
 * For a section a link can point at (/budgets#savings or /budgets?section=savings): once `ready`,
 * scroll it into view and return `true` for a moment, so the section can ring itself and it's clear
 * which card you were brought to. Also reacts to `focusSection(id)` while the page is open.
 */
export function useSectionFocus(id: string, ready: boolean) {
  const [on, setOn] = useState(false);

  useEffect(() => {
    if (!ready) return;
    let start: number | undefined;
    let stop: number | undefined;
    const go = () => {
      const el = document.getElementById(id);
      if (!el) return;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
      window.clearTimeout(start);
      window.clearTimeout(stop);
      setOn(false);
      start = window.setTimeout(() => {
        setOn(true);
        stop = window.setTimeout(() => setOn(false), 1500);
      }, reduce ? 0 : 380);
      // Tidy the address so a reload doesn't jump again.
      const params = new URLSearchParams(window.location.search);
      params.delete("section");
      const rest = params.toString();
      window.history.replaceState(window.history.state, "", window.location.pathname + (rest ? `?${rest}` : ""));
    };

    const params = new URLSearchParams(window.location.search);
    if (window.location.hash === `#${id}` || params.get("section") === id) go();
    const onEvent = (e: Event) => {
      if ((e as CustomEvent<string>).detail === id) go();
    };
    const onHash = () => {
      if (window.location.hash === `#${id}`) go();
    };
    window.addEventListener(EVENT, onEvent);
    window.addEventListener("hashchange", onHash);
    return () => {
      window.removeEventListener(EVENT, onEvent);
      window.removeEventListener("hashchange", onHash);
      window.clearTimeout(start);
      window.clearTimeout(stop);
    };
  }, [id, ready]);

  return on;
}

/** The ring a focused section wears (see useSectionFocus). Keep `SECTION_RING_BASE` on always so it fades in and out. */
export const SECTION_RING_BASE = "transition-[box-shadow] duration-500 ease-out motion-reduce:transition-none";
export const SECTION_RING_ON = "ring-2 ring-primary/60 ring-offset-2 ring-offset-background shadow-[0_0_0_6px_hsl(var(--primary)/0.12)]";
