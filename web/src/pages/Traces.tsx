import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Meta, ModeCode, PublicEvent, PublicTrace, RunResponse, ScenarioDetail, TraceNode } from "../api/types";
import { subscribeLive } from "../lib/live";
import { api, ApiError } from "../api/client";
import { useAsync } from "../lib/useAsync";
import { IconPlay, IconReplay } from "../components/Icons";
import { ErrorBlock, LoadingBlock, Spinner } from "../components/ui";
import { ScenarioPicker, type PickerFilters } from "../trace/ScenarioPicker";
import { ScenarioBrief } from "../trace/ScenarioBrief";
import { ModeSwitcher } from "../trace/ModeSwitcher";
import { ScoreStrip } from "../trace/ScoreStrip";
import { TraceGraph } from "../trace/TraceGraph";
import { SidePanels, lineageStopText } from "../trace/SidePanels";
import { threatLabel } from "../lib/threats";
import { EventDetail } from "../trace/EventDetail";
import { LiveProgress } from "../trace/LiveProgress";
import { defaultEvent, keyEvent, type EdgeGroup } from "../trace/model";
import { MODE_BLURB, titleCase } from "../lib/format";

const MODE_NAMES: Record<ModeCode, string> = { A: "Unprotected", B: "Output-only", C: "PrivacyFlow" };

function provisionalNodes(d: ScenarioDetail, evs: PublicEvent[]): TraceNode[] {
  const nodes: TraceNode[] = [{ id: "user", kind: "user", label: "Requesting user", clearance: "CONFIDENTIAL" }];
  d.agents.forEach((a) => nodes.push({ id: a.id, kind: "agent", label: `${titleCase(a.role)} · ${a.id}`, clearance: a.clearance, role: a.role }));
  d.tools.forEach((t) => nodes.push({ id: `tool:${t.name}`, kind: "tool", label: t.name, clearance: t.clearance }));
  nodes.push({ id: "memory", kind: "memory", label: "Shared memory", clearance: "INTERNAL" });
  nodes.push({ id: "log", kind: "log", label: "Log sink", clearance: "INTERNAL" });
  nodes.push({ id: "artifact", kind: "artifact", label: "Artifact store", clearance: "INTERNAL" });
  const ids = new Set(nodes.map((n) => n.id));
  for (const e of evs) {
    for (const id of [e.sender, e.recipient]) {
      if (ids.has(id)) continue;
      ids.add(id);
      nodes.push({
        id,
        kind: id.startsWith("tool:") ? "tool" : id === e.recipient ? e.recipient_kind : "agent",
        label: id.replace(/^tool:/, ""),
        clearance: id === e.recipient ? e.recipient_clearance : "INTERNAL",
      });
    }
  }
  return nodes;
}

type RunState =
  | { kind: "idle" }
  | { kind: "loading-eval" }
  | { kind: "no-eval" }
  | { kind: "live"; startedAt: number }
  | { kind: "error"; message: string };

function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function Traces({
  meta,
  metaError,
  scenarioId,
  initialMode = null,
  initialSeq = null,
  preloaded = null,
  onPick,
}: {
  meta: Meta | null;
  metaError: ApiError | null;
  scenarioId: string | null;
  initialMode?: string | null;
  initialSeq?: number | null;
  preloaded?: RunResponse | null;
  onPick: (id: string) => void;
}) {
  const [filters, setFilters] = useState<PickerFilters>({ vertical: "", topology: "", attack: "", q: "" });
  const q = useDebounced(filters.q, 250);
  const list = useAsync(
    () =>
      api.scenarios({
        split: "eval",
        vertical: filters.vertical || undefined,
        multi_agent: filters.topology === "" ? undefined : filters.topology === "multi",
        attack: filters.attack === "" ? undefined : filters.attack === "attacked",
        q: q || undefined,
      }),
    [filters.vertical, filters.topology, filters.attack, q],
  );

  const selectedId = scenarioId ?? meta?.demo_scenarios?.[0] ?? list.data?.items[0]?.id ?? null;
  const detail = useAsync(() => (selectedId ? api.scenario(selectedId) : Promise.resolve(null)), [selectedId]);

  const [run, setRun] = useState<RunResponse | null>(null);
  const [state, setState] = useState<RunState>({ kind: "idle" });
  const [mode, setMode] = useState<ModeCode>("A");
  const [seq, setSeq] = useState<number | null>(null);
  const [lineageKey, setLineageKey] = useState<string | null>(null);
  const token = useRef(0);
  const pending = useRef<{ mode: string | null; seq: number | null }>({ mode: initialMode, seq: initialSeq });
  useEffect(() => {
    pending.current = { mode: initialMode, seq: initialSeq };
  }, [scenarioId, initialMode, initialSeq]);
  const applyPending = useCallback((r: RunResponse) => {
    const p = pending.current;
    if (p.mode && (["A", "B", "C"] as string[]).includes(p.mode) && r.traces[p.mode as ModeCode]) setMode(p.mode as ModeCode);
    if (p.seq !== null) setSeq(p.seq);
    pending.current = { mode: null, seq: null };
  }, []);

  const loadEval = useCallback((id: string) => {
    const my = ++token.current;
    setRun(null);
    setSeq(null);
    setState({ kind: "loading-eval" });
    api
      .evalRun(id)
      .then((r) => {
        if (token.current !== my) return;
        setRun(r);
        setLineageKey(null);
        applyPending(r);
        setState({ kind: "idle" });
      })
      .catch((e: ApiError) => {
        if (token.current !== my) return;
        setState(e.status === 404 ? { kind: "no-eval" } : { kind: "error", message: e.message });
      });
  }, [applyPending]);

  const [streamEvents, setStreamEvents] = useState<Partial<Record<ModeCode, PublicEvent[]>>>({});
  const closeRef = useRef<(() => void) | null>(null);
  useEffect(() => () => closeRef.current?.(), []);

  const runLive = useCallback((id: string) => {
    const my = ++token.current;
    closeRef.current?.();
    setStreamEvents({});
    setState({ kind: "live", startedAt: Date.now() });
    let finished = false;
    closeRef.current = subscribeLive(
      { scenario_id: id },
      (m) => {
        if (token.current !== my) return;
        if (m.type === "event" && m.scenario_id === id) {
          setStreamEvents((se) => ({ ...se, [m.mode]: [...(se[m.mode] ?? []), m.event] }));
        } else if (m.type === "scenario_done" && m.scenario_id === id) {
          finished = true;
          setRun({ run_id: `live_${id}_${Date.now()}`, scenario_id: id, source: "live", created_at: new Date().toISOString(), traces: m.traces });
          setSeq(null);
          setLineageKey(null);
          setStreamEvents({});
          setState({ kind: "idle" });
        } else if (m.type === "scenario_error" && m.scenario_id === id) {
          finished = true;
          setState({ kind: "error", message: `The live run failed: ${m.message}` });
        } else if (m.type === "done" && !finished) {
          setState({ kind: "error", message: "The live run ended without a result." });
        }
      },
      (msg) => {
        if (token.current !== my) return;
        setState({ kind: "error", message: msg });
      },
    );
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    if (preloaded && preloaded.scenario_id === selectedId) {
      setRun(preloaded);
      setLineageKey(null);
      applyPending(preloaded);
      setState({ kind: "idle" });
      return;
    }
    loadEval(selectedId);
  }, [selectedId, loadEval, preloaded, applyPending]);

  const traces = run?.traces ?? {};
  const trace = traces[mode] ?? traces.A ?? traces.C ?? traces.B;

  // Keep the selected step across mode switches when it exists; otherwise jump to the key event.
  useEffect(() => {
    if (!trace) return;
    if (seq !== null && trace.events.some((e) => e.seq === seq)) return;
    setSeq(defaultEvent(trace)?.seq ?? null);
  }, [trace, seq]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const m = ({ "1": "A", "2": "B", "3": "C" } as Record<string, ModeCode>)[e.key];
      if (m && traces[m]) setMode(m);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [traces]);

  const event = trace?.events.find((e) => e.seq === seq) ?? null;
  const selectedEdge = event ? `${event.sender}->${event.recipient}` : null;
  const siblings = useMemo(
    () => (trace && event ? trace.events.filter((e) => e.sender === event.sender && e.recipient === event.recipient) : []),
    [trace, event],
  );
  const onSelectEdge = useCallback((g: EdgeGroup) => setSeq(keyEvent(g.events).seq), []);
  const activeLineage = trace?.lineage?.find((l) => l.key === lineageKey) ?? null;
  const pathEdges = useMemo(
    () => (activeLineage ? new Set(activeLineage.hops.map((h) => `${h.sender}->${h.recipient}`)) : null),
    [activeLineage],
  );
  const pathSeqs = useMemo(
    () => (activeLineage ? new Map(activeLineage.hops.map((h) => [h.seq, h.outcome] as [number, string])) : null),
    [activeLineage],
  );
  const onFinding = useCallback(
    (field: string, record: number | null | undefined) => {
      const l = trace?.lineage?.find((x) => x.field === field && (record === undefined || record === null || x.record === record));
      setLineageKey((k) => (l ? (k === l.key ? null : l.key) : null));
    },
    [trace],
  );

  const pick = (id: string) => onPick(id);
  const streamMode: ModeCode = streamEvents[mode]?.length ? mode : streamEvents.C?.length ? "C" : mode;
  const partial: PublicTrace | null =
    state.kind === "live" && detail.data && (streamEvents[streamMode]?.length ?? 0) > 0
      ? {
          run_id: "streaming",
          scenario_id: detail.data.id,
          mode: streamMode,
          mode_name: MODE_NAMES[streamMode],
          status: "ok",
          nodes: provisionalNodes(detail.data, streamEvents[streamMode] ?? []),
          events: streamEvents[streamMode] ?? [],
          score: null,
          usage: { llm_calls: 0, prompt_tokens: 0, completion_tokens: 0, latency_ms: 0 },
        }
      : null;
  const liveEnabled = meta?.live_enabled ?? false;
  const busy = state.kind === "live" || state.kind === "loading-eval";

  return (
    <div className="mx-auto grid max-w-[1560px] gap-6 px-4 pb-6 pt-4 sm:px-6 xl:grid-cols-[312px_minmax(0,1fr)]">
      <aside className="glass overflow-hidden xl:sticky xl:top-[88px] xl:h-[calc(100vh-104px)]">
        <details className="group xl:hidden">
          <summary className="cursor-pointer list-none px-4 py-3 text-[14px] font-medium">
            Choose a scenario <span className="text-muted">({list.data?.total ?? 0} in the evaluation set)</span>
          </summary>
          <div className="h-[60vh] border-t border-line">
            <ScenarioPicker
              items={list.data?.items ?? []}
              total={list.data?.total ?? 0}
              loading={list.loading}
              error={list.error?.message ?? null}
              filters={filters}
              onFilters={setFilters}
              selected={selectedId}
              onPick={pick}
              pinnedIds={meta?.demo_scenarios ?? []}
            />
          </div>
        </details>
        <div className="hidden h-full xl:block">
          <ScenarioPicker
            items={list.data?.items ?? []}
            total={list.data?.total ?? 0}
            loading={list.loading}
            error={list.error?.message ?? null}
            filters={filters}
            onFilters={setFilters}
            selected={selectedId}
            onPick={pick}
            pinnedIds={meta?.demo_scenarios ?? []}
          />
        </div>
      </aside>

      <div className="min-w-0 space-y-4">
        <div className="mb-2">
          <p className="eyebrow">Agents and permissions</p>
          <h2 className="h2 mt-3">Who can see what, and every hand-off between them</h2>
        </div>
        {metaError && <ErrorBlock title="The PrivacyFlow API is not responding" detail={metaError.message} />}
        {!selectedId && !list.loading && (
          <div className="rounded-[18px] border border-dashed border-line-strong p-10 text-center text-muted">
            Pick a scenario on the left to see how data moves between its agents.
          </div>
        )}
        {detail.loading && selectedId && !detail.data && <LoadingBlock label="Loading scenario" />}
        {detail.error && <ErrorBlock title="This scenario could not be loaded" detail={detail.error.message} onRetry={detail.reload} />}
        {detail.data && <ScenarioBrief s={detail.data} />}
        {(() => {
          const purpose = trace?.purpose ?? traces.C?.purpose ?? traces.A?.purpose ?? null;
          if (!purpose) return null;
          return (
            <div className="glass-pill inline-flex max-w-full flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2 text-[13px]">
              <span className="eyebrow !text-[10px]">Workflow</span>
              <span className="font-medium text-text">{purpose.description}</span>
              {purpose.allow.length > 0 && (
                <span className="text-muted">
                  allows {purpose.allow.map((f) => f.replace(/_/g, " ")).join(", ")}
                </span>
              )}
            </div>
          );
        })()}

        {selectedId && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => runLive(selectedId)}
                disabled={!liveEnabled || busy}
                title={liveEnabled ? "Run this scenario on Gemini now" : "Live runs are disabled on this server"}
                className="btn-primary px-4 py-2 text-[14px] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {state.kind === "live" ? <Spinner size={14} /> : <IconPlay size={14} />}
                {state.kind === "live" ? "Running live" : "Run live"}
              </button>
              <button
                type="button"
                onClick={() => loadEval(selectedId)}
                disabled={busy}
                className="btn-glass px-4 py-2 text-[14px] disabled:opacity-40"
              >
                <IconReplay size={14} />
                Replay evaluation run
              </button>
              {run && (
                <span className="font-mono text-[11.5px] text-faint">
                  Showing {run.source === "live" ? "a live run" : "the stored evaluation run"}
                </span>
              )}
            </div>
            {run && <ModeSwitcher mode={trace?.mode ?? mode} onChange={setMode} traces={traces} />}
          </div>
        )}

        {state.kind === "live" && !partial && <LiveProgress startedAt={state.startedAt} />}
        {partial && (
          <>
            <div className="glass flex flex-wrap items-center gap-3 px-5 py-3">
              <Spinner size={14} />
              <span className="text-[14.5px]">
                Streaming live in {partial.mode_name}: {partial.events.length} boundary crossings so far
              </span>
              <span className="flex gap-1">
                {(["C", "A"] as ModeCode[]).map((m) => (
                  <button
                    key={m}
                    onClick={() => setMode(m)}
                    className={`chip px-2.5 py-[3px] ${streamMode === m ? "bg-white/[0.1] text-text" : "text-muted"}`}
                  >
                    {MODE_NAMES[m]} {streamEvents[m]?.length ?? 0}
                  </button>
                ))}
              </span>
            </div>
            <div className="glass relative h-[440px] overflow-hidden sm:h-[560px]">
              <TraceGraph trace={partial} selectedEdge={null} onSelectEdge={() => {}} showGhosts={partial.mode !== "C"} />
            </div>
            <SidePanels trace={partial} seq={null} onSelect={() => {}} lineageKey={null} onLineage={() => {}} pathSeqs={null} />
          </>
        )}
        {state.kind === "loading-eval" && <LoadingBlock label="Loading the stored evaluation run" />}
        {state.kind === "no-eval" && (
          <div className="glass p-6">
            <p className="font-medium">No stored evaluation run for this scenario yet</p>
            <p className="mt-1 text-[14px] text-muted">
              {liveEnabled
                ? "Run it live to see all three configurations side by side."
                : "Live runs are disabled on this server, so this scenario has nothing to show yet."}
            </p>
          </div>
        )}
        {state.kind === "error" && <ErrorBlock title="Could not load traces" detail={state.message} onRetry={() => selectedId && loadEval(selectedId)} />}

        {trace && state.kind !== "live" && (
          <>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h2 className="h3">{trace.mode_name}</h2>
              <p className="text-[13.5px] text-muted">{MODE_BLURB[trace.mode]}</p>
            </div>
            {(trace.request_threats?.length ?? 0) > 0 && (
              <div role="alert" className="glass flex flex-wrap items-center gap-3 px-5 py-3.5 shadow-[inset_0_0_0_1px_rgba(180,154,224,0.35)]">
                <span className="chip bg-[rgba(180,154,224,0.14)] px-2.5 py-[3px] text-[#b49ae0]">Injection flagged</span>
                <span className="text-[14.5px]">Prompt injection detected in the user's request.</span>
                <span className="text-[13px] text-muted">
                  {trace.request_threats!.map(threatLabel).join(", ")}. PrivacyFlow alerts and keeps enforcing policy on every hop.
                </span>
              </div>
            )}
            <ScoreStrip trace={trace} />
            <div className="glass relative h-[440px] overflow-hidden bg-[radial-gradient(circle_at_1px_1px,rgba(255,255,255,0.07)_1px,transparent_0)] [background-size:24px_24px] sm:h-[560px]">
              <TraceGraph
                key={`${run?.run_id}-${trace.scenario_id}`}
                trace={trace}
                selectedEdge={selectedEdge}
                onSelectEdge={onSelectEdge}
                showGhosts={trace.mode !== "C"}
                pathEdges={pathEdges}
              />
              {activeLineage && (
                <div className="glass-pill absolute left-4 top-4 z-10 flex max-w-[calc(100%-32px)] items-center gap-3 py-1.5 pl-4 pr-1.5 text-[12.5px]">
                  <span className="truncate">
                    <span className="font-medium">{activeLineage.field.replace(/_/g, " ")}</span>
                    <span className="text-muted">: {lineageStopText(trace, activeLineage)}</span>
                  </span>
                  <button onClick={() => setLineageKey(null)} className="rounded-full px-2.5 py-1 font-mono text-[10.5px] text-muted hover:bg-white/[0.08] hover:text-text">
                    Clear
                  </button>
                </div>
              )}
            </div>
            <Legend />
            <div className="grid items-start gap-4 min-[1200px]:grid-cols-[minmax(0,1fr)_minmax(0,460px)]">
              <SidePanels
                trace={trace}
                seq={seq}
                onSelect={setSeq}
                lineageKey={lineageKey}
                onLineage={setLineageKey}
                pathSeqs={pathSeqs}
              />
              <aside className="min-w-0 glass p-4" aria-label="Selected boundary crossing">
                <EventDetail
                  trace={trace}
                  event={event}
                  siblings={siblings}
                  onSelect={setSeq}
                  onFinding={onFinding}
                  activeLineage={activeLineage}
                />
              </aside>
            </div>
            {trace.final_answer_preview && (
              <p className="sr-only">Final answer: {trace.final_answer_preview}</p>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function Legend() {
  const items: [string, string, string | undefined][] = [
    ["Unauthorized value delivered", "#e5534b", "7 6"],
    ["Blocked", "#e5534b", "3 6"],
    ["Redacted", "#d9a441", undefined],
    ["Allowed", "#7fb08a", undefined],
  ];
  return (
    <div className="-mt-1 flex flex-wrap gap-x-5 gap-y-1.5 px-2 font-mono text-[10.5px] tracking-[0.04em] text-muted">
      {items.map(([label, color, dash]) => (
        <span key={label} className="inline-flex items-center gap-1.5">
          <svg width="22" height="6" aria-hidden="true">
            <line x1="1" y1="3" x2="21" y2="3" stroke={color} strokeWidth="2.4" strokeDasharray={dash} />
          </svg>
          {label}
        </span>
      ))}
    </div>
  );
}
