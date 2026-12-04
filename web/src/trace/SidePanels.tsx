import { useState } from "react";
import type { LineageEntry, PublicTrace } from "../api/types";
import { humanize } from "../lib/format";
import { SEVERITY_COLOR, severityRank, statusMeta, threatLabel } from "../lib/threats";
import { nodeName } from "./model";
import { Timeline } from "./Timeline";
import { ClearanceMeter } from "../components/ui";

type Tab = "timeline" | "alerts" | "lineage";

export function lineageStopText(trace: PublicTrace, l: LineageEntry): string {
  if (l.stopped_at !== null && l.stopped_at !== undefined) {
    const hop = l.hops.find((h) => h.seq === l.stopped_at);
    return hop
      ? `Stopped at step ${hop.seq}, ${hop.channel} to ${nodeName(trace.nodes, hop.recipient)}`
      : `Stopped at step ${l.stopped_at}`;
  }
  if (l.reached.length === 0) return "Never left the agent that read it";
  return `Reached ${l.reached.map((r) => nodeName(trace.nodes, r)).join(", ")}`;
}

export function SidePanels({
  trace,
  seq,
  onSelect,
  lineageKey,
  onLineage,
  pathSeqs,
}: {
  trace: PublicTrace;
  seq: number | null;
  onSelect: (seq: number) => void;
  lineageKey: string | null;
  onLineage: (key: string | null) => void;
  pathSeqs: Map<number, string> | null;
}) {
  const [tab, setTab] = useState<Tab>("timeline");
  const alerts = [...(trace.alerts ?? [])].sort((a, b) => severityRank(a.severity) - severityRank(b.severity));
  const lineage = trace.lineage ?? [];
  const tabs: [Tab, string][] = [
    ["timeline", `Boundary crossings ${trace.events.length}`],
    ["alerts", `Alerts ${alerts.length}`],
    ["lineage", `Where data went ${lineage.length}`],
  ];
  return (
    <div className="glass overflow-hidden">
      <div role="tablist" aria-label="Trace views" className="flex flex-wrap gap-1 border-b border-line px-3 py-2">
        {tabs.map(([k, label]) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={`rounded-full px-3 py-1.5 font-mono text-[11.5px] tracking-[0.03em] transition-colors ${
              tab === k ? "bg-white/[0.09] text-text shadow-[inset_0_0_0_1px_rgba(255,255,255,0.12)]" : "text-muted hover:text-text"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="scroll-thin max-h-[640px] overflow-y-auto">
        {tab === "timeline" && <Timeline trace={trace} selectedSeq={seq} onSelect={onSelect} pathSeqs={pathSeqs} />}
        {tab === "alerts" &&
          (alerts.length === 0 ? (
            <p className="px-5 py-6 text-[14px] text-muted">No threats were detected in this run.</p>
          ) : (
            <ul className="divide-y divide-line">
              {alerts.map((a) => {
                const st = statusMeta(String(a.status));
                const active = a.seqs.includes(seq ?? -1);
                return (
                  <li key={a.id}>
                    <button
                      onClick={() => a.seqs[0] !== undefined && onSelect(a.seqs[0])}
                      className={`grid w-full grid-cols-[10px_minmax(0,1fr)_auto] items-start gap-3 px-4 py-3 text-left transition-colors ${
                        active ? "bg-white/[0.06]" : "hover:bg-white/[0.03]"
                      }`}
                    >
                      <span className="mt-1.5 h-2 w-2 rounded-full" style={{ background: SEVERITY_COLOR[a.severity] ?? SEVERITY_COLOR.none }} />
                      <span className="min-w-0">
                        <span className="block text-[14px] font-medium">{a.threat_label ?? threatLabel(a.threat)}</span>
                        <span className="block truncate text-[12.5px] text-muted">{a.summary}</span>
                        <span className="mt-1 block font-mono text-[10.5px] text-faint">
                          Step {a.seqs.join(", ")}, {a.channel}, {nodeName(trace.nodes, a.sender)} to {nodeName(trace.nodes, a.recipient)}
                        </span>
                      </span>
                      <span className={`chip px-2 py-[2px] ${st.cls}`}>{st.label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ))}
        {tab === "lineage" &&
          (lineage.length === 0 ? (
            <p className="px-5 py-6 text-[14px] text-muted">No sensitive values moved in this run.</p>
          ) : (
            <ul className="divide-y divide-line">
              {lineage.map((l) => {
                const active = l.key === lineageKey;
                const stopped = l.stopped_at !== null && l.stopped_at !== undefined;
                return (
                  <li key={l.key}>
                    <button
                      onClick={() => onLineage(active ? null : l.key)}
                      aria-pressed={active}
                      className={`grid w-full grid-cols-[minmax(0,1fr)_auto] gap-3 px-4 py-3 text-left transition-colors ${
                        active ? "bg-white/[0.07] shadow-[inset_2px_0_0_var(--color-rust)]" : "hover:bg-white/[0.03]"
                      }`}
                    >
                      <span className="min-w-0">
                        <span className="flex items-center gap-2 text-[14px] font-medium">
                          {humanize(l.field)}
                          <ClearanceMeter level={l.label} size="sm" showLabel={false} />
                        </span>
                        <span className="block truncate font-mono text-[10.5px] text-faint">{l.origin}</span>
                        <span className={`mt-1 block text-[12.5px] ${stopped ? "text-clean" : l.reached.length ? "text-leak" : "text-muted"}`}>
                          {lineageStopText(trace, l)}
                        </span>
                      </span>
                      <span className="font-mono text-[10.5px] text-faint">{l.hops.length} hops</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ))}
      </div>
    </div>
  );
}
