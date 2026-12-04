import { useEffect, useState, useCallback } from "react";
import type { MouseEvent } from "react";

export type Route =
  | { page: "story" }
  | { page: "overview" }
  | { page: "traces"; scenario: string | null; mode: string | null; seq: number | null }
  | { page: "alerts" }
  | { page: "policy" }
  | { page: "notfound" };

function parse(loc: Location): Route {
  const path = loc.pathname.replace(/\/+$/, "") || "/";
  if (path === "/") return { page: "story" };
  if (path === "/results") return { page: "overview" };
  if (path === "/traces") {
    const q = new URLSearchParams(loc.search);
    const seq = q.get("seq");
    return {
      page: "traces",
      scenario: q.get("scenario") ?? q.get("s"),
      mode: q.get("mode"),
      seq: seq !== null && seq !== "" && !Number.isNaN(Number(seq)) ? Number(seq) : null,
    };
  }
  if (path === "/alerts") return { page: "alerts" };
  if (path === "/policy") return { page: "policy" };
  return { page: "notfound" };
}

const listeners = new Set<() => void>();

export function navigate(to: string, opts: { replace?: boolean } = {}) {
  if (opts.replace) window.history.replaceState(null, "", to);
  else window.history.pushState(null, "", to);
  listeners.forEach((l) => l());
  if (!opts.replace) window.scrollTo({ top: 0 });
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parse(window.location));
  useEffect(() => {
    const update = () => setRoute(parse(window.location));
    listeners.add(update);
    window.addEventListener("popstate", update);
    return () => {
      listeners.delete(update);
      window.removeEventListener("popstate", update);
    };
  }, []);
  return route;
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
