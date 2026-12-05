import { useCallback } from "react";
import type { MouseEvent } from "react";

export const SECTIONS = ["story", "domains", "agents", "live", "dataset", "results"] as const;
export type SectionId = (typeof SECTIONS)[number];

export function scrollToSection(id: string, behavior: ScrollBehavior = "smooth") {
  const el = document.getElementById(id);
  if (!el) return;
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ behavior: reduce ? "auto" : behavior, block: "start" });
  const url = new URL(window.location.href);
  url.hash = id;
  window.history.replaceState(null, "", url.pathname + url.search + url.hash);
}

/** Kept for compatibility: in-page anchors (#section) scroll smoothly; other paths map to sections. */
export function navigate(to: string) {
  const map: Record<string, string> = { "/": "story", "/results": "results", "/traces": "agents", "/alerts": "results", "/policy": "dataset" };
  const hash = to.startsWith("#") ? to.slice(1) : map[to.split("?")[0]] ?? "story";
  scrollToSection(hash);
}

export function useLinkHandler() {
  return useCallback((e: MouseEvent<HTMLAnchorElement>) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const href = e.currentTarget.getAttribute("href");
    if (!href || href.startsWith("http")) return;
    e.preventDefault();
    navigate(href);
  }, []);
}
