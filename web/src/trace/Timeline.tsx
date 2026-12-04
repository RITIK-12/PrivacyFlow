import type { PublicTrace } from "../api/types";
import { previewToText } from "../lib/preview";
import { eventOutcome, nodeName, OUTCOME_COLOR } from "./model";
import { SEVERITY_COLOR, threatLabel } from "../lib/threats";

const OUTCOME_WORD = { leak: "Leaked", block: "Blocked", redact: "Redacted", allow: "Allowed" } as const;

export function Timeline({
  trace,
  selectedSeq,
  onSelect,
  pathSeqs = null,
}: {
  trace: PublicTrace;
  selectedSeq: number | null;
  onSelect: (seq: number) => void;
  pathSeqs?: Map<number, string> | null;
}) {
  const events = [...trace.events].sort((a, b) => a.seq - b.seq);
  if (events.length === 0) {
    return <p className="px-4 py-6 text-[14px] text-muted">This run recorded no boundary crossings.</p>;
  }
  return (
    <ol className="relative" aria-label="Boundary crossings in order">
      {events.map((e) => {
        const o = eventOutcome(e);
        const active = e.seq === selectedSeq;
        const snippet = previewToText(e.preview_delivered ?? e.preview_attempted);
        const onPath = pathSeqs?.get(e.seq);
        const threats = e.threats ?? [];
        return (
          <li key={e.seq}>
            <button
              type="button"
              onClick={() => onSelect(e.seq)}
              aria-current={active ? "step" : undefined}
              className={`group grid w-full grid-cols-[34px_54px_minmax(0,1fr)_auto] items-center gap-3 border-l-2 px-3 py-2.5 text-left transition-colors ${
                active ? "border-rust bg-white/[0.06]" : onPath ? "border-text/60 bg-white/[0.045]" : pathSeqs ? "border-transparent opacity-45" : "border-transparent hover:bg-white/[0.03]"
              }`}
            >
              <span className="text-[12px] text-faint tabular">{String(e.seq).padStart(2, "0")}</span>
              <span
                className="rounded px-1.5 py-[2px] text-center text-[11.5px] font-semibold tabular ring-1"
                style={{ color: OUTCOME_COLOR[o], boxShadow: `inset 0 0 0 1px ${OUTCOME_COLOR[o]}55` }}
              >
                {e.channel}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[13.5px]">
                  {nodeName(trace.nodes, e.sender)}
                  <span className="text-faint"> to </span>
                  {nodeName(trace.nodes, e.recipient)}
                </span>
                <span className="block truncate text-[12px] text-faint">
                  {e.preview_delivered === null ? "Not delivered" : snippet}
                </span>
                {(threats.length > 0 || onPath) && (
                  <span className="mt-1 flex flex-wrap gap-1">
                    {threats.map((t) => (
                      <span
                        key={t}
                        className="chip inline-flex items-center gap-1 bg-white/[0.05] px-2 py-[1px] text-[10px] text-text/80"
                      >
                        <span className="h-1.5 w-1.5 rounded-full" style={{ background: SEVERITY_COLOR[e.severity ?? "none"] }} />
                        {threatLabel(t)}
                      </span>
                    ))}
                    {onPath && (
                      <span className="chip bg-white/[0.08] px-2 py-[1px] text-[10px] text-text">value {onPath}</span>
                    )}
                  </span>
                )}
              </span>
              <span className="text-[12px] font-medium" style={{ color: OUTCOME_COLOR[o] }}>
                {OUTCOME_WORD[o]}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
