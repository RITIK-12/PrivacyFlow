import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import type { Meta } from "../api/types";
import { USE_FIXTURES } from "../api/client";
import { SECTIONS, useLinkHandler } from "../lib/router";

const NAV: { href: string; label: string; id: string }[] = [
  { href: "#story", label: "Story", id: "story" },
  { href: "#live", label: "Live", id: "live" },
  { href: "#results", label: "Results", id: "results" },
  { href: "#traces", label: "Traces", id: "traces" },
  { href: "#alerts", label: "Alerts", id: "alerts" },
  { href: "#policy", label: "Policy", id: "policy" },
];

function useScrollSpy(): string {
  const [active, setActive] = useState<string>("story");
  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY + window.innerHeight * 0.3;
      let current = "story";
      for (const id of SECTIONS) {
        const el = document.getElementById(id);
        if (el && el.offsetTop <= y) current = id;
      }
      setActive(current);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);
  return active;
}

export function Shell({ meta, children }: { meta: Meta | null; children: ReactNode }) {
  const onLink = useLinkHandler();
  const activeId = useScrollSpy();
  return (
    <div className="flex min-h-screen flex-col">
      <div className="ambient" aria-hidden="true" />
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-full focus:bg-panel focus:px-4 focus:py-2"
      >
        Skip to content
      </a>
      <header className="sticky top-3 z-40 px-3 pt-3">
        <nav
          aria-label="Primary"
          className="nav-pill mx-auto flex max-w-[720px] items-center justify-between gap-1 py-1.5 pl-4 pr-1 sm:gap-2 sm:pl-5 sm:pr-1.5"
        >
          <a href="#story" onClick={onLink} className="shrink-0 font-serif text-[17px] font-semibold tracking-tight text-text sm:text-[19px]">
            PrivacyFlow
          </a>
          <div className="flex items-center sm:gap-0.5">
            {NAV.map((n) => {
              const active = activeId === n.id;
              return (
                <a
                  key={n.href}
                  href={n.href}
                  onClick={onLink}
                  aria-current={active ? "page" : undefined}
                  className={`rounded-full px-[4px] py-1.5 font-mono text-[10px] transition-colors sm:px-3 sm:text-[12.5px] ${
                    active ? "glass-pill text-text" : "text-muted hover:text-text"
                  }`}
                >
                  {n.label}
                </a>
              );
            })}
          </div>
        </nav>
      </header>
      <main id="main" className="flex-1">
        {children}
      </main>
      <footer className="mx-auto mt-16 flex w-full max-w-[1240px] flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 pb-10 font-mono text-[11.5px] text-faint sm:px-8">
        <span>PrivacyFlow, a data-flow firewall for AI agents</span>
        <span className="flex flex-wrap gap-x-5 gap-y-1">
          {USE_FIXTURES && <span className="text-redact">Fixture data</span>}
          {meta && (
            <>
              <span>
                Model <span className="text-muted">{meta.model}</span>
              </span>
              <span>
                Policy <span className="text-muted">{meta.policy_version}</span> {meta.policy_hash}
              </span>
              <span>
                AgentLeak <span className="text-muted">{meta.dataset_commit}</span>
              </span>
            </>
          )}
        </span>
      </footer>
    </div>
  );
}
