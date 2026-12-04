import { useEffect, useState } from "react";
import type { LineageEntry, PublicEvent, PublicTrace } from "../api/types";
import { SEVERITY_COLOR, THREAT_HELP, threatLabel } from "../lib/threats";
import { lineageStopText } from "./SidePanels";
import { ActionPill, ClearanceMeter, Tag, actionWord } from "../components/ui";
import { IconChevron } from "../components/Icons";
import { renderPreview } from "../lib/preview";
import { clearanceWord, humanize, ms } from "../lib/format";
import { eventOutcome, nodeById, ruleMeta } from "./model";

const TONE: Record<string, string> = {
  clean: "text-clean ring-clean/35 bg-clean-soft",
  redact: "text-redact ring-redact/40 bg-redact-soft",
  cap: "text-cap ring-cap/40 bg-cap-soft",
  min: "text-[#e09a7d] ring-[#e09a7d]/40 bg-[rgba(184,70,42,0.16)]",
  leak: "text-leak ring-leak/40 bg-leak-soft",
  neutral: "text-muted ring-line-strong bg-white/[0.03]",
};

export function RuleChip({ rule }: { rule: string }) {
  const m = ruleMeta(rule);
  return (
    <span
      className={`chip inline-flex items-center gap-1.5 px-2.5 py-[3px] ring-1 ${TONE[m.tone]}`}
      title={m.help}
    >
      {m.tone === "min" && (
        <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true">
          <circle cx="6" cy="6" r="4.6" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <path d="M3.5 6h5" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      )}
      {m.tone === "cap" && (
        <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M1 4h10M1 4v6h10V4" fill="none" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      )}
      {m.label}
    </span>
  );
}

export function EventDetail({
  trace,
  event,
  siblings,
  onSelect,
  onFinding,
  activeLineage = null,
}: {
  trace: PublicTrace;
  event: PublicEvent | null;
  siblings: PublicEvent[];
  onSelect: (seq: number) => void;
  onFinding?: (field: string, record: number | null | undefined) => void;
  activeLineage?: LineageEntry | null;
}) {
  const [view, setView] = useState<"delivered" | "attempted">("delivered");
  useEffect(() => {
    setView("delivered");
  }, [event?.seq, trace.mode]);

  if (!event) {
    return (
      <div className="flex h-full min-h-[240px] items-center justify-center rounded-[18px] border border-dashed border-line-strong p-6 text-center text-[14px] text-muted">
        Select an edge in the graph or an event in the timeline to see what crossed that boundary.
      </div>
    );
  }

  const sender = nodeById(trace.nodes, event.sender);
  const recipient = nodeById(trace.nodes, event.recipient);
  const outcome = eventOutcome(event);
  const differs = !event.enforced && event.would_action !== event.action;
  const meta = ruleMeta(event.rule);
  const text = view === "delivered" ? event.preview_delivered : event.preview_attempted;
  const blockedView = view === "delivered" && event.preview_delivered === null;

  return (
    <div className="flex flex-col gap-4">
      {siblings.length > 1 && (
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Events on this connection">
          {siblings.map((s) => (
            <button
              key={s.seq}
              role="tab"
              aria-selected={s.seq === event.seq}
              onClick={() => onSelect(s.seq)}
              className={`rounded-md px-2 py-1 text-[12px] tabular ring-1 transition-colors ${
                s.seq === event.seq ? "bg-text text-night ring-text" : "text-muted ring-line-strong hover:text-text"
              }`}
            >
              Step {s.seq}, {s.channel}
            </button>
          ))}
        </div>
      )}

      <div>
        <p className="text-[13px] text-muted">
          Step {event.seq}, {event.channel} {event.channel_name.toLowerCase()}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[15px]">
          <span className="font-semibold">{sender?.label ?? event.sender}</span>
          <IconChevron size={14} className="text-faint" />
          <span className="font-semibold">{recipient?.label ?? event.recipient}</span>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-muted">
          {sender && (
            <span className="inline-flex items-center gap-1.5">
              From <ClearanceMeter level={sender.clearance} size="sm" />
            </span>
          )}
          <span className="inline-flex items-center gap-1.5">
            To <ClearanceMeter level={event.recipient_clearance} size="sm" />
          </span>
        </div>
      </div>

      <div className="rounded-lg border border-line bg-night/50 p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <ActionPill action={event.action} />
          {outcome === "leak" && <Tag tone="leak">Unauthorized value delivered</Tag>}
          <RuleChip rule={event.rule} />
          <span className="ml-auto text-[11.5px] text-faint tabular" title="Enforcement decision time">
            {ms(event.latency_ms)}
          </span>
        </div>
        {differs && (
          <p className="mt-2.5 text-[13px] text-redact/90">
            Not enforced in this mode. PrivacyFlow would have {actionWord(event.would_action).toLowerCase()} this transfer.
          </p>
        )}
        <p className="mt-2.5 text-[13.5px] leading-relaxed text-text/90">{event.reason}</p>
        {meta.help && <p className="mt-1 text-[12.5px] text-faint">{meta.help}</p>}
      </div>

      {(event.threats?.length ?? 0) > 0 && (
        <div className="rounded-[14px] bg-white/[0.035] p-3.5 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]">
          <p className="eyebrow mb-2">Threats detected</p>
          <ul className="space-y-2">
            {event.threats!.map((t) => (
              <li key={t} className="text-[13.5px]">
                <span className="flex items-center gap-2 font-medium">
                  <span className="h-2 w-2 rounded-full" style={{ background: SEVERITY_COLOR[event.severity ?? "none"] }} />
                  {threatLabel(t)}
                  <span className="font-mono text-[10.5px] uppercase tracking-[0.1em]" style={{ color: SEVERITY_COLOR[event.severity ?? "none"] }}>
                    {event.severity}
                  </span>
                </span>
                {THREAT_HELP[t] && <span className="mt-0.5 block pl-4 text-[12.5px] text-muted">{THREAT_HELP[t]}</span>}
              </li>
            ))}
          </ul>
          {(event.injection_signals?.length ?? 0) > 0 && (
            <p className="mt-2.5 flex flex-wrap gap-1.5 pl-4">
              <span className="text-[12px] text-faint">Matched signatures</span>
              {event.injection_signals!.map((sig) => (
                <span key={sig} className="chip bg-[rgba(180,154,224,0.14)] px-2 py-[1px] text-[#b49ae0]">
                  {sig}
                </span>
              ))}
            </p>
          )}
        </div>
      )}

      {event.findings.length > 0 && (
        <div>
          <p className="mb-2 text-[13px] text-muted">Detected values and where they came from. Select one to trace its path.</p>
          <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line">
            {event.findings.map((f, i) => {
              const hasPath = trace.lineage?.some((l) => l.field === f.field && (f.record == null || l.record === f.record));
              const isActive = activeLineage && activeLineage.field === f.field && (f.record == null || activeLineage.record === f.record);
              return (
              <li
                key={i}
                role={hasPath ? "button" : undefined}
                tabIndex={hasPath ? 0 : undefined}
                onClick={() => hasPath && onFinding?.(f.field, f.record)}
                onKeyDown={(e) => {
                  if (hasPath && (e.key === "Enter" || e.key === " ")) {
                    e.preventDefault();
                    onFinding?.(f.field, f.record);
                  }
                }}
                className={`grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 px-3 py-2 text-[13px] ${
                  hasPath ? "cursor-pointer hover:bg-white/[0.04]" : ""
                } ${isActive ? "bg-white/[0.07] shadow-[inset_2px_0_0_var(--color-rust)]" : ""}`}
              >
                <span className="flex items-center gap-2">
                  <span className="font-medium">{humanize(f.field)}</span>
                  {f.above_clearance && (
                    <span className="rounded bg-leak-soft px-1 text-[11px] text-leak" title="Label exceeds the recipient's clearance">
                      above clearance
                    </span>
                  )}
                </span>
                <ClearanceMeter level={f.label} size="sm" />
                <span className="truncate font-mono text-[11.5px] text-faint" title={f.origin}>
                  {f.origin}
                </span>
                <span className="text-right font-mono text-[11.5px] text-muted">{f.masked}</span>
                {isActive && activeLineage && (
                  <span className="col-span-2 mt-1 text-[12px] text-text/85">{lineageStopText(trace, activeLineage)}</span>
                )}
              </li>
              );
            })}
          </ul>
        </div>
      )}

      <div>
        <div className="mb-2 flex items-center justify-between gap-3">
          <p className="text-[13px] text-muted">Payload</p>
          <div className="inline-flex rounded-md bg-night p-0.5 ring-1 ring-line" role="tablist" aria-label="Payload view">
            {(["delivered", "attempted"] as const).map((v) => (
              <button
                key={v}
                role="tab"
                aria-selected={view === v}
                onClick={() => setView(v)}
                className={`rounded px-2.5 py-1 text-[12px] transition-colors ${
                  view === v ? "bg-raised text-text" : "text-muted hover:text-text"
                }`}
              >
                {v === "delivered" ? "Delivered" : "Attempted"}
              </button>
            ))}
          </div>
        </div>
        <article className="paper relative overflow-hidden rounded-md px-5 pb-5 pt-4">
          <header className="mb-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 border-b border-ink/15 pb-2.5 font-sans text-[11.5px] text-ink-muted">
            <span>From</span>
            <span className="truncate text-ink">
              {sender?.label ?? event.sender} ({clearanceWord(sender?.clearance)})
            </span>
            <span>To</span>
            <span className="truncate text-ink">
              {recipient?.label ?? event.recipient} ({clearanceWord(event.recipient_clearance)})
            </span>
            <span>Via</span>
            <span className="text-ink">
              {event.channel} {event.channel_name}
            </span>
          </header>
          {blockedView ? (
            <div className="relative py-6">
              <p className="select-none text-[15px] leading-[1.75] text-ink/25 blur-[2.5px]" aria-hidden="true">
                {renderPreview(event.preview_attempted, { variant: "paper" })}
              </p>
              <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 -rotate-[5deg] rounded border-[2.5px] border-[#a32a1c] px-3 py-1 font-sans text-[17px] font-bold text-[#a32a1c]">
                Not delivered
              </span>
            </div>
          ) : (
            <p className="whitespace-pre-wrap break-words text-[15px] leading-[1.75]">
              {renderPreview(text, { variant: "paper" })}
            </p>
          )}
        </article>
        <p className="mt-2 text-[11.5px] text-faint">
          Values are masked. Red marks are values outside this scenario's allowed fields; ink bars are text removed by
          enforcement.
        </p>
      </div>
    </div>
  );
}
