"use client";

import { useEffect, useRef } from "react";

/**
 * The landing page's motion: a reading-progress bar along the top, and
 * sections ([data-reveal]) that rise in as they scroll into view. Anything
 * already on screen when the page opens is shown straight away, so nothing
 * above the fold blinks.
 */
export function LandingEffects() {
  const bar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = document.documentElement;
    const items = [...document.querySelectorAll<HTMLElement>("[data-reveal]")];
    for (const el of items) if (el.getBoundingClientRect().top < window.innerHeight * 0.95) el.classList.add("is-in");
    root.classList.add("reveal-ready");
    // Header links (#pricing, #faq…) glide to their section, on this page only.
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (smooth) root.style.scrollBehavior = "smooth";

    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          e.target.classList.add("is-in");
          io.unobserve(e.target);
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.12 },
    );
    // data-reveal="repeat" plays again every time: once it has dropped out of
    // view below the screen (the reader scrolled back up), it resets, so
    // scrolling down to it again replays the animation.
    const again = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) e.target.classList.add("is-in");
          else if (e.boundingClientRect.top > window.innerHeight) e.target.classList.remove("is-in");
        }
      },
      { threshold: 0.12 },
    );
    for (const el of items) {
      if (el.dataset.reveal === "repeat") again.observe(el);
      else if (!el.classList.contains("is-in")) io.observe(el);
    }

    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const max = root.scrollHeight - window.innerHeight;
        if (bar.current) bar.current.style.transform = `scaleX(${max > 0 ? Math.min(1, window.scrollY / max) : 0})`;
      });
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      io.disconnect();
      again.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      root.classList.remove("reveal-ready");
      root.style.scrollBehavior = "";
    };
  }, []);

  return (
    <div
      ref={bar}
      aria-hidden
      className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[3px] origin-left bg-gradient-to-r from-indigo-500 via-violet-500 to-purple-500"
      style={{ transform: "scaleX(0)" }}
    />
  );
}
