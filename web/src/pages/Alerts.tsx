import { useEffect, useMemo, useState } from "react";
import type { Alert, AlertsResponse } from "../api/types";
import { api } from "../api/client";
import { useAsync } from "../lib/useAsync";
import { navigate } from "../lib/router";
import { ErrorBlock, LoadingBlock, Reveal } from "../components/ui";
import { IconChevron, IconSearch } from "../components/Icons";
import { humanize, shortId, titleCase } from "../lib/format";
import { MODE_LABEL, SEVERITY_COLOR, SEVERITY_ORDER, severityRank, statusMeta, threatLabel, THREAT_HELP } from "../lib/threats";

type Filters = {
  mode: string;
  threat: string;
  severity: string;
  status: string;
  channel: string;
  field: string;
  vertical: string;
  q: string;
};

const EMPTY: Filters = { mode: "C", threat: "", severity: "", status: "", channel: "", field: "", vertical: "", q: "" };

function useDebounced<T>(v: T, ms: number) {
  const [d, setD] = useState(v);
  useEffect(() => {
    const t = setTimeout(() => setD(v), ms);
    return () => clearTimeout(t);
  }, [v, ms]);
  return d;
}

export function AlertsPage({ onOpenTrace }: { onOpenTrace: (scenario: string, mode: string, seq: number | null) => void }) {
  const [f, setF] = useState<Filters>(EMPTY);
  const q = useDebounced(f.q, 250);
  const [tick, setTick] = useState(0);
  const [updatedAt, setUpdatedAt] = useState<number>(Date.now());
  const res = useAsync(
    () =>
      api.alerts({
        mode: f.mode,
        threat: f.threat || undefined,
        severity: f.severity || undefined,
        status: f.status || undefined,
        channel: f.channel || undefined,
        field: f.field || undefined,
        vertical: f.vertical || undefined,
        q: q || undefined,
        limit: 200,
      }),
    [f.mode, f.threat, f.severity, f.status, f.channel, f.field, f.vertical, q, tick],
  );

  // Live feel: refresh quietly every 15 seconds.
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 15000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (res.data) setUpdatedAt(Date.now());
  }, [res.data]);

  const [last, setLast] = useState<AlertsResponse | null>(null);
  useEffect(() => {
    if (res.data) setLast(res.data);
  }, [res.data]);
  const data = res.data ?? last;
  const set = (k: keyof Filters, v: string) => setF((o) => ({ ...o, [k]: o[k] === v && k !== "mode" ? "" : v }));
  const anyFilter = (Object.keys(EMPTY) as (keyof Filters)[]).some((k) => k !== "mode" && f[k] !== EMPTY[k]);

  return (
    <div className="mx-auto max-w-[1240px] px-5 pb-6 pt-4 sm:px-8">
      <Reveal>
        <p className="eyebrow">Alerts</p>
        <h2 className="h2 mt-3 max-w-[30ch]">Every risky hop, with what was done about it</h2>
        <p className="mt-3 max-w-[64ch] text-[15.5px] text-muted">
          Each alert is one threat detected at an agent boundary: the channel, who sent what to whom, which fields, and
          whether PrivacyFlow blocked it, redacted it, flagged it or only observed it. Open any alert to see the trace.
        </p>
      </Reveal>

      <div className="mt-10 flex flex-wrap items-center justify-between gap-4">
        <div role="radiogroup" aria-label="Mode" className="glass-pill inline-flex p-1">
          {(["C", "A", "B"] as const).map((m) => (
            <button
              key={m}
              role="radio"
              aria-checked={f.mode === m}
              onClick={() => set("mode", m)}
              className={`rounded-full px-3.5 py-1.5 text-[13px] transition-colors ${
                f.mode === m
                  ? "bg-white/[0.09] text-text shadow-[inset_0_1px_0_rgba(255,255,255,0.16),inset_0_0_0_1px_rgba(255,255,255,0.12)]"
                  : "text-muted hover:text-text"
              }`}
            >
              {MODE_LABEL[m]}
              {data?.facets.mode?.[m] !== undefined && (
                <span className="ml-1.5 font-mono text-[10.5px] text-faint">{data.facets.mode[m]}</span>
              )}
            </button>
          ))}
        </div>
        <span className="inline-flex items-center gap-2 font-mono text-[11px] text-faint">
          <span className="relative inline-flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-clean/60" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-clean" />
          </span>
          Refreshes every 15 s, last at {new Date(updatedAt).toLocaleTimeString()}
        </span>
      </div>
      {f.mode === "A" && (
        <p className="mt-3 max-w-[72ch] text-[14px] text-muted">
          Shadow mode: what PrivacyFlow would alert on without blocking anything. Use it to tune policy before you
          enforce.
        </p>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
        <aside className="glass h-fit p-5 lg:sticky lg:top-[88px]">
          <label className="relative block">
            <span className="sr-only">Search alerts</span>
            <IconSearch size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" />
            <input
              value={f.q}
              onChange={(e) => setF((o) => ({ ...o, q: e.target.value }))}
              placeholder="Search summaries, fields, scenarios"
              className="glass-pill w-full py-2 pl-9 pr-3 text-[13.5px] placeholder:text-faint focus:outline-none"
            />
          </label>
          <FacetGroup title="Threat" k="threat" facets={data?.facets.threat} value={f.threat} onPick={set} label={threatLabel} />
          <FacetGroup
            title="Severity"
            k="severity"
            facets={data?.facets.severity}
            value={f.severity}
            onPick={set}
            label={titleCase}
            order={SEVERITY_ORDER}
            dot={(s) => SEVERITY_COLOR[s]}
          />
          <FacetGroup title="Status" k="status" facets={data?.facets.status} value={f.status} onPick={set} label={(s) => statusMeta(s).label} />
          <FacetGroup title="Channel" k="channel" facets={data?.facets.channel} value={f.channel} onPick={set} label={(s) => s} sortKeys />
          <FacetGroup title="Field" k="field" facets={data?.facets.field} value={f.field} onPick={set} label={humanize} limit={10} />
          <FacetGroup title="Domain" k="vertical" facets={data?.facets.vertical} value={f.vertical} onPick={set} label={titleCase} />
          {anyFilter && (
            <button onClick={() => setF((o) => ({ ...EMPTY, mode: o.mode }))} className="btn-glass mt-5 px-3.5 py-1.5 text-[12.5px]">
              Clear filters
            </button>
          )}
        </aside>

        <section aria-label="Alert feed" className="min-w-0">
          {res.loading && !data && <LoadingBlock label="Loading alerts" />}
          {res.error && !data && res.error.status === 404 && <EmptyState />}
          {res.error && !data && res.error.status !== 404 && (
            <ErrorBlock title="Alerts could not be loaded" detail={res.error.message} onRetry={res.reload} />
          )}
          {data && (
            <>
              <p className="mb-3 font-mono text-[11.5px] text-faint">
                {data.items.length < data.total ? `Showing ${data.items.length} of ${data.total}` : `${data.total} alerts`}
              </p>
              {data.items.length === 0 ? (
                <div className="glass p-8 text-muted">
                  {anyFilter ? "No alerts match these filters. Clear a filter to widen the feed." : "No alerts in this mode yet."}
                </div>
              ) : (
                <ul className="glass divide-y divide-line overflow-hidden">
                  {[...data.items]
                    .sort((a, b) => severityRank(a.severity) - severityRank(b.severity))
                    .map((a) => (
                      <AlertRow key={a.id} a={a} onOpen={onOpenTrace} />
                    ))}
                </ul>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="glass p-8 sm:p-10">
      <p className="eyebrow">No alerts yet</p>
      <h2 className="h3 mt-3">Alerts appear once the evaluation runs or a live run finishes.</h2>
      <p className="mt-3 max-w-[60ch] text-[15px] text-muted">
        Open a scenario in Traces and run it live to generate alerts for that run.
      </p>
      <a href="#traces" onClick={(e) => (e.preventDefault(), navigate("#traces"))} className="btn-primary mt-6 px-4 py-2 text-[14px]">
        Open traces
      </a>
    </div>
  );
}

function FacetGroup({
  title,
  k,
  facets,
  value,
  onPick,
  label,
  order,
  dot,
  limit,
  sortKeys,
}: {
  title: string;
  k: keyof Filters;
  facets?: Record<string, number>;
  value: string;
  onPick: (k: keyof Filters, v: string) => void;
  label: (s: string) => string;
  order?: string[];
  dot?: (s: string) => string | undefined;
  limit?: number;
  sortKeys?: boolean;
}) {
  const entries = useMemo(() => {
    let e = Object.entries(facets ?? {});
    if (order) e = e.sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]));
    else if (sortKeys) e = e.sort((a, b) => a[0].localeCompare(b[0]));
    else e = e.sort((a, b) => b[1] - a[1]);
    if (value && !e.some(([x]) => x === value)) e = [[value, 0], ...e];
    return limit ? e.slice(0, limit) : e;
  }, [facets, order, sortKeys, limit, value]);
  if (entries.length === 0) return null;
  return (
    <div className="mt-5">
      <p className="eyebrow mb-2.5">{title}</p>
      <div className="flex flex-wrap gap-1.5">
        {entries.map(([key, n]) => {
          const active = value === key;
          return (
            <button
              key={key}
              onClick={() => onPick(k, key)}
              aria-pressed={active}
              className={`chip inline-flex items-center gap-1.5 px-2.5 py-1 transition-colors ${
                active
                  ? "bg-text text-night"
                  : "bg-[rgba(28,27,32,0.55)] text-muted shadow-[inset_0_1px_0_rgba(255,255,255,0.1),inset_0_0_0_1px_rgba(255,255,255,0.09)] hover:text-text"
              }`}
              title={k === "threat" ? THREAT_HELP[key] : undefined}
            >
              {dot?.(key) && <span className="h-1.5 w-1.5 rounded-full" style={{ background: dot(key) }} />}
              {label(key)}
              <span className={active ? "text-night/60" : "text-faint"}>{n}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function AlertRow({ a, onOpen }: { a: Alert; onOpen: (scenario: string, mode: string, seq: number | null) => void }) {
  const st = statusMeta(String(a.status));
  const seq = a.seqs?.[0];
  const href = `/traces?scenario=${encodeURIComponent(a.scenario_id)}&mode=${a.mode}${seq !== undefined ? `&seq=${seq}` : ""}`;
  return (
    <li>
      <a
        href={href}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey) return;
          e.preventDefault();
          onOpen(a.scenario_id, a.mode, seq ?? null);
        }}
        className="group grid gap-x-4 gap-y-2 px-5 py-4 transition-colors hover:bg-white/[0.035] sm:grid-cols-[14px_minmax(0,1fr)_auto]"
      >
        <span
          className="mt-1.5 hidden h-2.5 w-2.5 rounded-full sm:block"
          style={{ background: SEVERITY_COLOR[a.severity] ?? SEVERITY_COLOR.none, boxShadow: a.severity === "critical" ? "0 0 10px rgba(229,83,75,0.6)" : undefined }}
          title={`Severity: ${a.severity}`}
        />
        <span className="min-w-0">
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-2 font-serif text-[18px] font-semibold leading-tight">
              <span className="h-2 w-2 rounded-full sm:hidden" style={{ background: SEVERITY_COLOR[a.severity] }} />
              {a.threat_label ?? threatLabel(a.threat)}
            </span>
            <span className="font-mono text-[10.5px] uppercase tracking-[0.1em]" style={{ color: SEVERITY_COLOR[a.severity] }}>
              {a.severity}
            </span>
          </span>
          <span className="mt-1 block text-[14.5px] text-text/85">{a.summary}</span>
          {(a.signals?.length ?? 0) > 0 && (
            <span className="mt-1.5 flex flex-wrap gap-1.5">
              {a.signals!.map((sig) => (
                <span key={sig} className="chip bg-[rgba(180,154,224,0.14)] px-2 py-[1px] text-[#b49ae0]">
                  {sig}
                </span>
              ))}
            </span>
          )}
          <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12.5px] text-muted">
            <span className="chip bg-white/[0.06] px-2 py-[1px] text-text/80">{a.channel}</span>
            <span>
              {a.sender} <span className="text-faint">to</span> {a.recipient}
            </span>
            {a.fields.slice(0, 4).map((x) => (
              <span key={x} className="chip bg-white/[0.04] px-2 py-[1px] text-muted">
                {humanize(x)}
              </span>
            ))}
            {a.fields.length > 4 && <span className="text-faint">+{a.fields.length - 4}</span>}
          </span>
        </span>
        <span className="flex flex-row flex-wrap items-center gap-2 sm:flex-col sm:items-end sm:justify-between">
          <span className={`chip px-2.5 py-[3px] ${st.cls}`}>{st.label}</span>
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-faint">
            {shortId(a.scenario_id)}
            {a.vertical && <span>{titleCase(a.vertical)}</span>}
            {a.source === "live" && <span className="text-clean">live</span>}
            <IconChevron size={12} className="transition-transform group-hover:translate-x-0.5" />
          </span>
        </span>
      </a>
    </li>
  );
}
