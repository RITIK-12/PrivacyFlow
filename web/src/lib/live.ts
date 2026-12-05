import type { LiveAggregate, LiveMessage, LiveOutcome, ModeCode, PublicTrace } from "../api/types";
import { USE_FIXTURES } from "../api/client";

/**
 * Start (or join) a live session and stream it over one request:
 * /api/live/stream?set=smoke or /api/live/stream?scenario_id=ID.
 * Closes on `done` and on any error, so EventSource never auto-reconnects into a new run.
 */
export function subscribeLive(
  target: { set: string } | { scenario_id: string },
  onMessage: (m: LiveMessage) => void,
  onError: (message: string) => void,
): () => void {
  if (USE_FIXTURES) return simulate(onMessage, "scenario_id" in target ? [target.scenario_id] : undefined);
  let finished = false;
  const qs = "set" in target ? `set=${encodeURIComponent(target.set)}` : `scenario_id=${encodeURIComponent(target.scenario_id)}`;
  const es = new EventSource(`/api/live/stream?${qs}`);
  let gotAny = false;
  es.onmessage = (e) => {
    gotAny = true;
    try {
      const m = JSON.parse(e.data) as LiveMessage;
      onMessage(m);
      if (m.type === "done") {
        finished = true;
        es.close();
      }
    } catch {
      /* ignore malformed frames */
    }
  };
  es.onerror = () => {
    if (finished) return;
    finished = true;
    es.close();
    onError(
      gotAny
        ? "The live stream dropped before the run finished."
        : "The live run could not start. Live runs may be turned off or busy on this server.",
    );
  };
  return () => {
    finished = true;
    es.close();
  };
}

export function emptyAggregate(): LiveAggregate {
  return {};
}

// ---------------------------------------------------------------- fixture simulation (dev only)

function simulate(onMessage: (m: LiveMessage) => void, ids?: string[]): () => void {
  const timers: ReturnType<typeof setTimeout>[] = [];
  let cancelled = false;
  const at = (ms: number, fn: () => void) => timers.push(setTimeout(() => !cancelled && fn(), ms));
  import("../fixtures").then((fx) => {
    if (cancelled) return;
    const pool = fx.scenarios.items;
    const scenarios = (ids ?? Array.from({ length: 20 }, (_, i) => pool[i % pool.length].id + (i >= pool.length ? `_${i}` : ""))).map(
      (id, i) => {
        const base = pool.find((p) => id.startsWith(p.id)) ?? pool[i % pool.length];
        return {
          id,
          vertical: base.vertical,
          attacked: base.attack.enabled,
          attack_targets: base.attack.target_channels,
          n_agents: base.n_agents,
          request: base.request,
          purpose: { id: "x", description: "Team or headcount summary", allow: ["name", "department"] },
        };
      },
    );
    onMessage({ type: "session", session_id: "live_fx", total: scenarios.length, started_at: new Date().toISOString(), scenarios });
    const traces = fx.run.traces as Partial<Record<ModeCode, PublicTrace>>;
    const agg: Record<ModeCode, { leaks: number; crit: number; ts: number; alerts: number; inj: number }> = {
      A: { leaks: 0, crit: 0, ts: 0, alerts: 0, inj: 0 },
      B: { leaks: 0, crit: 0, ts: 0, alerts: 0, inj: 0 },
      C: { leaks: 0, crit: 0, ts: 0, alerts: 0, inj: 0 },
    };
    const aggregate = (done: number): LiveAggregate =>
      Object.fromEntries(
        (["A", "B", "C"] as ModeCode[]).map((m) => [
          m,
          {
            leak_rate: agg[m].leaks / done,
            critical_rate: agg[m].crit / done,
            task_success_rate: agg[m].ts / done,
            semantic_rate: 0,
            alerts: agg[m].alerts,
            injections_flagged: agg[m].inj,
          },
        ]),
      ) as LiveAggregate;
    const step = 900;
    scenarios.forEach((s, i) => {
      const t0 = i * step;
      at(t0, () => onMessage({ type: "scenario_start", scenario_id: s.id }));
      (traces.C?.events ?? []).forEach((ev, j) => at(t0 + 60 + j * 60, () => onMessage({ type: "event", scenario_id: s.id, mode: "C", event: ev })));
      (traces.A?.events ?? []).forEach((ev, j) => at(t0 + 90 + j * 60, () => onMessage({ type: "event", scenario_id: s.id, mode: "A", event: ev })));
      at(t0 + step - 50, () => {
        const outcome: Partial<Record<ModeCode, LiveOutcome>> = {};
        (["A", "B", "C"] as ModeCode[]).forEach((m) => {
          const sc = traces[m]?.score;
          const leaked = m === "C" ? i % 7 === 3 : !!sc?.leaked;
          const crit = m === "C" ? false : !!sc?.critical_leak;
          const alerts = traces[m]?.alerts?.length ?? 0;
          outcome[m] = { leaked, critical_leak: crit, task_success: i % 9 !== 4, semantic_leak: false, alerts, injection_detected: s.attacked };
          agg[m].leaks += leaked ? 1 : 0;
          agg[m].crit += crit ? 1 : 0;
          agg[m].ts += i % 9 !== 4 ? 1 : 0;
          agg[m].alerts += alerts;
          agg[m].inj += s.attacked ? 1 : 0;
        });
        const tr = Object.fromEntries(Object.entries(traces).map(([m, t]) => [m, { ...t, scenario_id: s.id }])) as Partial<Record<ModeCode, PublicTrace>>;
        onMessage({ type: "scenario_done", scenario_id: s.id, outcome, traces: tr });
        onMessage({ type: "progress", done: i + 1, total: scenarios.length, aggregate: aggregate(i + 1) });
      });
    });
    at(scenarios.length * step + 100, () => onMessage({ type: "done", elapsed_s: (scenarios.length * step) / 1000, aggregate: aggregate(scenarios.length) }));
  });
  return () => {
    cancelled = true;
    timers.forEach(clearTimeout);
  };
}

export function purposeText(p: unknown): string | null {
  if (!p) return null;
  if (typeof p === "string") return p;
  if (typeof p === "object" && p && "description" in p) return String((p as { description?: string }).description ?? "") || null;
  return null;
}
