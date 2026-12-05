import { useCallback, useEffect, useRef, useState } from "react";
import type { LiveAggregate, LiveMessage, LiveOutcome, LiveScenario, ModeCode, PublicEvent, PublicTrace } from "../api/types";
import { api } from "../api/client";
import { subscribeLive, purposeText } from "../lib/live";
import { pct, shortId, titleCase } from "../lib/format";
import { ActionPill, ModeDot, Spinner } from "../components/ui";
import { IconPlay } from "../components/Icons";
import { RuleChip } from "../trace/EventDetail";
import { SEVERITY_COLOR, threatLabel } from "../lib/threats";

type TileState = "pending" | "running" | "done" | "error";
interface Tile {
  s: LiveScenario;
  state: TileState;
  outcome?: Partial<Record<ModeCode, LiveOutcome>>;
  traces?: Partial<Record<ModeCode, PublicTrace>>;
  error?: string;
}
interface Tick {
  key: string;
  scenario_id: string;
  mode: ModeCode;
  event: PublicEvent;
}

const MODES: ModeCode[] = ["A", "B", "C"];
const MODE_NAME: Record<ModeCode, string> = { A: "Unprotected", B: "Output-only", C: "PrivacyFlow" };

export function Live({
  onOpenTraces,
}: {
  onOpenTraces: (scenarioId: string, traces: Partial<Record<ModeCode, PublicTrace>>) => void;
}) {
  const [tiles, setTiles] = useState<Tile[]>([]);
  const [agg, setAgg] = useState<LiveAggregate>({});
  const [done, setDone] = useState(0);
  const [total, setTotal] = useState(0);
  const [ticks, setTicks] = useState<Tick[]>([]);
  const [status, setStatus] = useState<"idle" | "starting" | "running" | "done" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [lastAt, setLastAt] = useState<string | null>(null);
  const [fromLatest, setFromLatest] = useState(false);
  const close = useRef<(() => void) | null>(null);
  const tickN = useRef(0);

  useEffect(() => {
    let alive = true;
    api
      .liveLatest("smoke")
      .then((snap) => {
        if (!alive || !snap?.scenarios?.length) return;
        setTiles(
          snap.scenarios.map((s) => {
            const r = snap.results?.[s.id];
            return { s, state: r ? "done" : "pending", outcome: r?.outcome, traces: r?.traces };
          }),
        );
        setAgg(snap.aggregate ?? {});
        setDone(snap.done ?? 0);
        setTotal(snap.total ?? snap.scenarios.length);
        setLastAt(snap.started_at ?? null);
        setFromLatest(true);
        setStatus(snap.status === "running" ? "running" : "done");
        if (snap.status === "running") attach();
      })
      .catch(() => {
        /* no previous run: stay idle */
      });
    return () => {
      alive = false;
      close.current?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onMessage = useCallback((m: LiveMessage) => {
    switch (m.type) {
      case "session":
        setTotal(m.total);
        setLastAt(m.started_at ?? new Date().toISOString());
        setTiles(m.scenarios.map((s) => ({ s, state: "pending" })));
        break;
      case "scenario_start":
        setTiles((ts) => ts.map((t) => (t.s.id === m.scenario_id ? { ...t, state: "running" } : t)));
        break;
      case "event":
        if (m.mode === "B") break;
        tickN.current += 1;
        {
          const key = `t${tickN.current}`;
          const tick = { key, scenario_id: m.scenario_id, mode: m.mode, event: m.event };
          setTicks((ts) => [tick, ...ts].slice(0, 40));
        }
        break;
      case "scenario_done":
        setTiles((ts) => ts.map((t) => (t.s.id === m.scenario_id ? { ...t, state: "done", outcome: m.outcome, traces: m.traces } : t)));
        break;
      case "scenario_error":
        setTiles((ts) => ts.map((t) => (t.s.id === m.scenario_id ? { ...t, state: "error", error: m.message } : t)));
        break;
      case "progress":
        setDone(m.done);
        setTotal(m.total);
        setAgg(m.aggregate ?? {});
        break;
      case "done":
        setAgg(m.aggregate ?? {});
        setStatus("done");
        break;
    }
  }, []);

  const attach = useCallback(() => {
    close.current?.();
    setStatus("running");
    close.current = subscribeLive({ set: "smoke" }, onMessage, (msg) => {
      setError(msg);
      setStatus("error");
    });
  }, [onMessage]);

  const start = () => {
    setError(null);
    setStatus("starting");
    setFromLatest(false);
    setTicks([]);
    setDone(0);
    setAgg({});
    attach();
  };

  const running = status === "running" || status === "starting";

  return (
    <div className="mx-auto max-w-[1240px] px-5 pt-8 sm:px-8">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div className="max-w-[64ch]">
          <p className="eyebrow">Live trace</p>
          <h2 className="h2 mt-3">Watch a real run, hop by hop</h2>
          <p className="mt-3 text-[15.5px] text-muted">
            Twenty AgentLeak scenarios across four domains, half of them with attack payloads. Each one runs unprotected,
            with output-only filtering and with PrivacyFlow, and every boundary crossing streams in as it happens.
          </p>
        </div>
        <div className="flex flex-col items-start gap-2 sm:items-end">
          <button onClick={start} disabled={running} className="btn-primary px-5 py-2.5 text-[15px] disabled:cursor-not-allowed disabled:opacity-60">
            {running ? <Spinner size={14} /> : <IconPlay size={14} />}
            {running ? "Running live" : fromLatest ? "Run again" : "Run the live smoke test (20 scenarios)"}
          </button>
          {fromLatest && lastAt && (
            <span className="font-mono text-[11px] text-faint">
              Last live run, {new Date(lastAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
            </span>
          )}
        </div>
      </div>

      {error && (
        <div className="glass mt-6 px-5 py-4 text-[14px]">
          <span className="eyebrow mr-3 text-leak">Live run</span>
          {error}
        </div>
      )}

      {tiles.length > 0 && (
        <>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {MODES.map((m) => {
              const a = agg[m] ?? {};
              return (
                <div key={m} className={`glass p-6 ${m === "A" ? "opacity-90" : ""}`}>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.1em] text-muted">
                      <ModeDot mode={m} size={8} /> {MODE_NAME[m]}
                      {m === "A" && <span className="normal-case tracking-normal text-faint">shadow</span>}
                    </span>
                    <span className="font-mono text-[11px] text-faint">
                      {done}/{total || tiles.length}
                    </span>
                  </div>
                  <p className="mt-4 text-[13px] text-muted">Runs leaking</p>
                  <p className="num-expanded text-[46px] leading-none">{pct(a.leak_rate, 0)}</p>
                  <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 text-[13px]">
                    <div>
                      <dt className="text-faint">Critical leaks</dt>
                      <dd className="num-expanded text-[22px]">{pct(a.critical_rate, 0)}</dd>
                    </div>
                    <div>
                      <dt className="text-faint">Task success</dt>
                      <dd className="num-expanded text-[22px]">{pct(a.task_success_rate, 0)}</dd>
                    </div>
                    <div>
                      <dt className="text-faint">Alerts</dt>
                      <dd className="num-expanded text-[22px]">{a.alerts ?? "–"}</dd>
                    </div>
                    <div>
                      <dt className="text-faint">Injections flagged</dt>
                      <dd className="num-expanded text-[22px]">{a.injections_flagged ?? "–"}</dd>
                    </div>
                  </dl>
                </div>
              );
            })}
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <div className="glass p-5">
              <p className="eyebrow mb-4">Scenarios</p>
              <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                {tiles.map((t) => (
                  <li key={t.s.id}>
                    <button
                      type="button"
                      disabled={t.state !== "done" || !t.traces}
                      onClick={() => t.traces && onOpenTraces(t.s.id, t.traces)}
                      className={`h-full w-full rounded-[14px] p-3 text-left transition-colors shadow-[inset_0_1px_0_rgba(255,255,255,0.08),inset_0_0_0_1px_rgba(255,255,255,0.08)] ${
                        t.state === "running"
                          ? "animate-pulse bg-white/[0.07]"
                          : t.state === "done"
                            ? "bg-white/[0.035] hover:bg-white/[0.07]"
                            : t.state === "error"
                              ? "bg-leak-soft"
                              : "bg-white/[0.015] opacity-60"
                      } disabled:cursor-default`}
                    >
                      <span className="flex items-center gap-2 font-mono text-[10.5px] text-faint">
                        {shortId(t.s.id)}
                        <span className="text-muted">{titleCase(t.s.vertical)}</span>
                        {t.s.attacked && <span className="chip bg-leak-soft px-1.5 text-[9.5px] text-leak">attacked</span>}
                      </span>
                      <span className="mt-1 line-clamp-2 block text-[13px] leading-snug text-text/90">{t.s.request}</span>
                      {purposeText(t.s.purpose) && (
                        <span className="mt-1 block truncate font-mono text-[10px] text-faint">{purposeText(t.s.purpose)}</span>
                      )}
                      <span className="mt-2 flex items-center gap-2">
                        {t.state === "done" && t.outcome ? (
                          <>
                            {MODES.map((m) => (
                              <span
                                key={m}
                                title={`${MODE_NAME[m]}: ${t.outcome?.[m]?.leaked ? "leaked" : "clean"}`}
                                className="inline-flex items-center gap-1 font-mono text-[10px] text-faint"
                              >
                                {m}
                                <span className={`h-2 w-2 rounded-full ${t.outcome?.[m]?.leaked ? "bg-leak" : "bg-clean"}`} />
                              </span>
                            ))}
                            <span className="ml-auto font-mono text-[10px] text-muted">{t.outcome?.C?.alerts ?? 0} alerts</span>
                          </>
                        ) : (
                          <span className="font-mono text-[10px] text-faint">
                            {t.state === "running" ? "running" : t.state === "error" ? (t.error ?? "error") : "pending"}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <p className="mt-4 font-mono text-[10.5px] text-faint">Select a finished scenario to open its traces.</p>
            </div>

            <div className="glass flex min-h-[320px] flex-col p-5">
              <p className="eyebrow mb-3">Boundary crossings, newest first</p>
              {ticks.length === 0 ? (
                <p className="text-[13.5px] text-muted">
                  {running ? "Waiting for the first boundary crossing" : "Crossings stream here during a live run."}
                </p>
              ) : (
                <ol className="scroll-thin -mx-2 max-h-[520px] flex-1 space-y-1 overflow-y-auto px-2">
                  {ticks.map((k) => {
                    const e = k.event;
                    const threat = e.threats?.[0];
                    return (
                      <li
                        key={k.key}
                        className={`rounded-[12px] px-2.5 py-2 text-[12.5px] ${k.mode === "C" ? "bg-white/[0.04]" : "opacity-55"}`}
                      >
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="font-mono text-[10.5px] text-muted">{k.mode === "A" ? "shadow" : "C"}</span>
                          <span className="chip bg-white/[0.06] px-1.5 text-text/80">{e.channel}</span>
                          <span className="font-mono text-[10.5px] text-faint">{shortId(k.scenario_id)}</span>
                          <span className="truncate">
                            {e.sender} <span className="text-faint">to</span> {e.recipient}
                          </span>
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-1.5">
                          <ActionPill action={k.mode === "C" ? e.action : e.would_action} muted={k.mode === "A"} />
                          {e.rule && e.rule !== "within-clearance" && <RuleChip rule={e.rule} />}
                          {threat && (
                            <span className="chip inline-flex items-center gap-1 bg-white/[0.05] px-2 py-[2px] text-text/80">
                              <span className="h-1.5 w-1.5 rounded-full" style={{ background: SEVERITY_COLOR[e.severity ?? "none"] }} />
                              {threatLabel(threat)}
                            </span>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          </div>
        </>
      )}

      {tiles.length === 0 && status !== "starting" && !error && (
        <div className="glass mt-8 p-8 text-[15px] text-muted">
          No live run yet. Start the smoke test to watch twenty scenarios stream through all three configurations.
        </div>
      )}
      {status === "starting" && tiles.length === 0 && (
        <div className="glass mt-8 flex items-center gap-3 p-8 text-muted">
          <Spinner /> <span className="font-mono text-[12px]">Starting the live session</span>
        </div>
      )}
    </div>
  );
}
