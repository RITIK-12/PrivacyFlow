import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Meta, ModeCode, RunResponse } from "../api/types";
import { api, ApiError } from "../api/client";
import { useAsync } from "../lib/useAsync";
import { navigate } from "../lib/router";
import { IconPlay, IconReplay } from "../components/Icons";
import { ErrorBlock, LoadingBlock, Spinner } from "../components/ui";
import { ScenarioPicker, type PickerFilters } from "../trace/ScenarioPicker";
import { ScenarioBrief } from "../trace/ScenarioBrief";
import { ModeSwitcher } from "../trace/ModeSwitcher";
import { ScoreStrip } from "../trace/ScoreStrip";
import { TraceGraph } from "../trace/TraceGraph";
import { Timeline } from "../trace/Timeline";
import { EventDetail } from "../trace/EventDetail";
import { LiveProgress } from "../trace/LiveProgress";
import { defaultEvent, keyEvent, type EdgeGroup } from "../trace/model";
import { MODE_BLURB } from "../lib/format";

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

export function Traces({ meta, metaError, scenarioId }: { meta: Meta | null; metaError: ApiError | null; scenarioId: string | null }) {
  const [filters, setFilters] = useState<PickerFilters>({ vertical: "", topology: "", attack: "", q: "" });
  const q = useDebounced(filters.q, 250);
  const list = useAsync(
    () =>
      api.scenarios({
        split: "heldout",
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
  const token = useRef(0);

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
        setState({ kind: "idle" });
      })
      .catch((e: ApiError) => {
        if (token.current !== my) return;
        setState(e.status === 404 ? { kind: "no-eval" } : { kind: "error", message: e.message });
      });
  }, []);

  const runLive = useCallback((id: string) => {
    const my = ++token.current;
    setState({ kind: "live", startedAt: Date.now() });
    api
      .runLive(id)
      .then((r) => {
        if (token.current !== my) return;
        setRun(r);
        setSeq(null);
        setState({ kind: "idle" });
      })
      .catch((e: ApiError) => {
        if (token.current !== my) return;
        setState({
          kind: "error",
          message: e.status === 503 ? `Live runs are unavailable: ${e.message}` : `The live run failed: ${e.message}`,
        });
      });
  }, []);

  useEffect(() => {
    if (selectedId) loadEval(selectedId);
  }, [selectedId, loadEval]);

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

  const pick = (id: string) => navigate(`/traces?s=${encodeURIComponent(id)}`, { replace: true });
  const liveEnabled = meta?.live_enabled ?? false;
  const busy = state.kind === "live" || state.kind === "loading-eval";

  return (
    <div className="mx-auto grid max-w-[1560px] gap-5 px-4 py-5 sm:px-6 xl:grid-cols-[312px_minmax(0,1fr)]">
      <aside className="overflow-hidden rounded-xl border border-line bg-panel/60 xl:sticky xl:top-[72px] xl:h-[calc(100vh-88px)]">
        <details className="group xl:hidden">
          <summary className="cursor-pointer list-none px-4 py-3 text-[14px] font-medium">
            Choose a scenario <span className="text-muted">({list.data?.total ?? 0} held-out)</span>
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
        {metaError && <ErrorBlock title="The PrivacyFlow API is not responding" detail={metaError.message} />}
        {!selectedId && !list.loading && (
          <div className="rounded-xl border border-dashed border-line-strong p-10 text-center text-muted">
            Pick a held-out scenario on the left to see how data moves between its agents.
          </div>
        )}
        {detail.loading && selectedId && !detail.data && <LoadingBlock label="Loading scenario" />}
        {detail.error && <ErrorBlock title="This scenario could not be loaded" detail={detail.error.message} onRetry={detail.reload} />}
        {detail.data && <ScenarioBrief s={detail.data} />}

        {selectedId && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => runLive(selectedId)}
                disabled={!liveEnabled || busy}
                title={liveEnabled ? "Run this scenario on Gemini now" : "Live runs are disabled on this server"}
                className="inline-flex items-center gap-2 rounded-lg bg-text px-3.5 py-2 text-[13.5px] font-semibold text-night transition-colors hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
              >
                {state.kind === "live" ? <Spinner size={14} /> : <IconPlay size={14} />}
                {state.kind === "live" ? "Running live" : "Run live"}
              </button>
              <button
                type="button"
                onClick={() => loadEval(selectedId)}
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-lg border border-line-strong px-3.5 py-2 text-[13.5px] text-text transition-colors hover:bg-panel disabled:opacity-40"
              >
                <IconReplay size={14} />
                Replay evaluation run
              </button>
              {run && (
                <span className="text-[12.5px] text-faint">
                  Showing {run.source === "live" ? "a live run" : "the stored evaluation run"}
                </span>
              )}
            </div>
            {run && <ModeSwitcher mode={trace?.mode ?? mode} onChange={setMode} traces={traces} />}
          </div>
        )}

        {state.kind === "live" && <LiveProgress startedAt={state.startedAt} />}
        {state.kind === "loading-eval" && <LoadingBlock label="Loading the stored evaluation run" />}
        {state.kind === "no-eval" && (
          <div className="rounded-xl border border-line bg-panel/70 p-6">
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
              <h2 className="text-[17px] font-semibold">{trace.mode_name}</h2>
              <p className="text-[13.5px] text-muted">{MODE_BLURB[trace.mode]}</p>
            </div>
            <ScoreStrip trace={trace} />
            <div className="relative h-[440px] overflow-hidden rounded-xl border border-line bg-[radial-gradient(circle_at_1px_1px,#2b3752_1px,transparent_0)] [background-size:22px_22px] sm:h-[560px]">
              <TraceGraph
                key={`${run?.run_id}-${trace.scenario_id}`}
                trace={trace}
                selectedEdge={selectedEdge}
                onSelectEdge={onSelectEdge}
                showGhosts={trace.mode !== "C"}
              />
              <Legend />
            </div>
            <div className="grid items-start gap-4 min-[1200px]:grid-cols-[minmax(0,1fr)_minmax(0,460px)]">
              <div className="overflow-hidden rounded-xl border border-line bg-panel/60">
                <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
                  <p className="text-[13.5px] font-medium">Boundary crossings</p>
                  <p className="text-[12px] text-faint tabular">{trace.events.length} events</p>
                </div>
                <div className="scroll-thin max-h-[640px] overflow-y-auto">
                  <Timeline trace={trace} selectedSeq={seq} onSelect={setSeq} />
                </div>
              </div>
              <aside className="min-w-0 rounded-xl border border-line bg-panel/60 p-4" aria-label="Selected boundary crossing">
                <EventDetail trace={trace} event={event} siblings={siblings} onSelect={setSeq} />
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
    ["Unauthorized value delivered", "#ff5c70", "7 6"],
    ["Blocked", "#ff5c70", "3 6"],
    ["Redacted", "#f2b23e", undefined],
    ["Allowed", "#47c29b", undefined],
  ];
  return (
    <div className="pointer-events-none absolute right-3 top-3 flex max-w-[calc(100%-24px)] flex-wrap justify-end gap-x-4 gap-y-1 rounded-lg bg-night/80 px-3 py-2 text-[11.5px] text-muted ring-1 ring-line backdrop-blur">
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
