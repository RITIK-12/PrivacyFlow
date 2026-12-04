import type { ReactNode } from "react";
import type { Meta } from "../api/types";
import { USE_FIXTURES } from "../api/client";
import type { Route } from "../lib/router";
import { useLinkHandler } from "../lib/router";
import { Wordmark } from "./Icons";

const NAV: { href: string; label: string; page: Route["page"] }[] = [
  { href: "/", label: "Results", page: "overview" },
  { href: "/traces", label: "Traces", page: "traces" },
  { href: "/policy", label: "Policy", page: "policy" },
];

export function Shell({ route, meta, children }: { route: Route; meta: Meta | null; children: ReactNode }) {
  const onLink = useLinkHandler();
  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded focus:bg-panel focus:px-3 focus:py-2"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-30 border-b border-line bg-night/85 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[1560px] items-center gap-4 px-4 sm:px-6">
          <a href="/" onClick={onLink} className="shrink-0" aria-label="PrivacyFlow home">
            <Wordmark />
          </a>
          <nav aria-label="Primary" className="ml-2 flex items-center gap-1 sm:ml-6">
            {NAV.map((n) => {
              const active = route.page === n.page;
              return (
                <a
                  key={n.href}
                  href={n.href}
                  onClick={onLink}
                  aria-current={active ? "page" : undefined}
                  className={`relative rounded-md px-2.5 py-1.5 text-[14px] transition-colors sm:px-3 ${
                    active ? "text-text" : "text-muted hover:text-text"
                  }`}
                >
                  {n.label}
                  {active && <span className="absolute inset-x-2.5 -bottom-[11px] h-[2px] rounded-full bg-redact sm:inset-x-3" />}
                </a>
              );
            })}
          </nav>
          <div className="ml-auto hidden items-center gap-4 text-[12.5px] text-muted md:flex">
            {USE_FIXTURES && (
              <span className="rounded-md bg-redact-soft px-2 py-0.5 text-redact ring-1 ring-redact/40">Fixture data</span>
            )}
            {meta && (
              <>
                <span title="Model under test">
                  <span className="text-faint">Model </span>
                  <span className="text-text/85">{meta.model}</span>
                </span>
                <span title="Pinned policy version and hash">
                  <span className="text-faint">Policy </span>
                  <span className="text-text/85">{meta.policy_version}</span>
                  <span className="ml-1 font-mono text-[11.5px] text-faint">{meta.policy_hash}</span>
                </span>
              </>
            )}
          </div>
        </div>
      </header>
      <main id="main" className="flex-1">
        {children}
      </main>
    </div>
  );
}
