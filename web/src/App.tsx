import { useCallback, useEffect, useRef, useState } from "react";
import type { ModeCode, PublicTrace, RunResponse } from "./api/types";
import { api } from "./api/client";
import { Shell } from "./components/Shell";
import { useAsync } from "./lib/useAsync";
import { scrollToSection } from "./lib/router";
import { Overview } from "./pages/Overview";
import { Traces } from "./pages/Traces";
import { PolicyPage } from "./pages/Policy";
import { Story } from "./pages/Story";
import { AlertsPage } from "./pages/Alerts";
import { Live } from "./pages/Live";

export interface TraceTarget {
  scenario: string | null;
  mode: string | null;
  seq: number | null;
  preloaded: RunResponse | null;
  nonce: number;
}

function initialTarget(): TraceTarget {
  const q = new URLSearchParams(window.location.search);
  const seq = q.get("seq");
  return {
    scenario: q.get("scenario") ?? q.get("s"),
    mode: q.get("mode"),
    seq: seq !== null && seq !== "" && !Number.isNaN(Number(seq)) ? Number(seq) : null,
    preloaded: null,
    nonce: 0,
  };
}

function writeUrl(t: { scenario: string | null; mode?: string | null; seq?: number | null }, hash = "#traces") {
  const q = new URLSearchParams();
  if (t.scenario) q.set("scenario", t.scenario);
  if (t.mode) q.set("mode", t.mode);
  if (t.seq !== null && t.seq !== undefined) q.set("seq", String(t.seq));
  const qs = q.toString();
  window.history.replaceState(null, "", `/${qs ? `?${qs}` : ""}${hash}`);
}

export function App() {
  const meta = useAsync(() => api.meta(), []);
  const [target, setTarget] = useState<TraceTarget>(initialTarget);
  const nonce = useRef(0);

  useEffect(() => {
    document.title = "PrivacyFlow | A data-flow firewall for AI agents";
    const t = initialTarget();
    const hash = window.location.hash.replace("#", "");
    const goal = t.scenario ? "traces" : hash;
    if (goal) setTimeout(() => scrollToSection(goal, "auto"), 350);
  }, []);

  const openTrace = useCallback((t: { scenario: string; mode?: string | null; seq?: number | null; preloaded?: RunResponse | null }) => {
    nonce.current += 1;
    setTarget({ scenario: t.scenario, mode: t.mode ?? null, seq: t.seq ?? null, preloaded: t.preloaded ?? null, nonce: nonce.current });
    writeUrl({ scenario: t.scenario, mode: t.mode, seq: t.seq });
    setTimeout(() => scrollToSection("traces"), 30);
  }, []);

  const pickScenario = useCallback((id: string) => {
    nonce.current += 1;
    setTarget({ scenario: id, mode: null, seq: null, preloaded: null, nonce: nonce.current });
    writeUrl({ scenario: id });
  }, []);

  const openLiveTraces = useCallback(
    (scenarioId: string, traces: Partial<Record<ModeCode, PublicTrace>>) => {
      openTrace({
        scenario: scenarioId,
        mode: "C",
        preloaded: { run_id: `live_${scenarioId}`, scenario_id: scenarioId, source: "live", created_at: new Date().toISOString(), traces },
      });
    },
    [openTrace],
  );

  return (
    <Shell meta={meta.data}>
      <section id="story" className="scroll-mt-24">
        <Story meta={meta.data} />
      </section>
      <section id="live" className="scroll-mt-24 pt-24">
        <Live onOpenTraces={openLiveTraces} />
      </section>
      <section id="results" className="scroll-mt-24 pt-12">
        <Overview meta={meta.data} />
      </section>
      <section id="traces" className="scroll-mt-20 pt-12">
        <Traces
          key={target.nonce}
          meta={meta.data}
          metaError={meta.error}
          scenarioId={target.scenario}
          initialMode={target.mode}
          initialSeq={target.seq}
          preloaded={target.preloaded}
          onPick={pickScenario}
        />
      </section>
      <section id="alerts" className="scroll-mt-24 pt-12">
        <AlertsPage onOpenTrace={(scenario, mode, seq) => openTrace({ scenario, mode, seq })} />
      </section>
      <section id="policy" className="scroll-mt-24 pt-12">
        <PolicyPage />
      </section>
    </Shell>
  );
}
