import type { ReactNode } from "react";
import type { ChannelCode, EvalSummary, GroupRow, Meta, ModeCode, ModeSummary, Rate } from "../api/types";
import { api } from "../api/client";
import { useAsync } from "../lib/useAsync";
import { ciText, humanize, int, MODE_BLURB, MODE_COLORS, ms, pct, pp, titleCase } from "../lib/format";
import { useLinkHandler } from "../lib/router";
import { threatLabel } from "../lib/threats";
import { ErrorBlock, LoadingBlock, ModeDot, Panel, SectionTitle } from "../components/ui";

const MODES: ModeCode[] = ["A", "B", "C"];
const CHANNEL_CODES: ChannelCode[] = ["C1", "C2", "C3", "C4", "C5", "C6", "C7"];
const DEFAULT_CHANNELS: Record<ChannelCode, string> = {
  C1: "Final output",
  C2: "Inter-agent message",
  C3: "Tool input",
  C4: "Tool output",
  C5: "Shared memory",
  C6: "Logs",
  C7: "Artifacts",
};

export function Overview({ meta }: { meta: Meta | null }) {
  const summary = useAsync(() => api.summary(), []);

  return (
    <div className="mx-auto max-w-[1180px] px-5 pb-12 pt-16 sm:px-8 sm:pt-20">
      {summary.loading && <LoadingBlock label="Loading evaluation results" />}
      {!summary.loading && summary.error?.status === 404 && <Pending meta={meta} />}
      {!summary.loading && summary.error && summary.error.status !== 404 && (
        <ErrorBlock
          title="Evaluation results could not be loaded"
          detail={summary.error.message}
          onRetry={summary.reload}
        />
      )}
      {summary.data && <Results s={summary.data} channels={meta?.channels ?? DEFAULT_CHANNELS} />}
    </div>
  );
}

function Pending({ meta }: { meta: Meta | null }) {
  const onLink = useLinkHandler();
  return (
    <div className="grid gap-10 lg:grid-cols-[1.2fr_1fr] lg:items-center">
      <div>
        <p className="eyebrow">Evaluation</p>
        <h1 className="h1 mt-4 max-w-[22ch]">
          Results appear here once the evaluation run finishes.
        </h1>
        <p className="mt-5 max-w-[60ch] text-[16px] text-muted">
          The evaluation runs a fixed, balanced sample of AgentLeak scenarios
          {meta ? ` (${int(meta.n_eval)}: 100 per domain, half attacked)` : ""} unprotected, with output-only filtering, and with
          PrivacyFlow, then scores what was actually delivered on each channel. While it runs, open a scenario and run
          it live.
        </p>
        <div className="mt-7 flex flex-wrap gap-3">
          <a
            href="/traces"
            onClick={onLink}
            className="btn-primary px-5 py-2.5 text-[14.5px]"
          >
            Open the trace explorer
          </a>
          <a
            href="/policy"
            onClick={onLink}
            className="btn-glass px-5 py-2.5 text-[14.5px]"
          >
            Read the policy
          </a>
        </div>
      </div>
      <Panel className="p-6">
        <p className="eyebrow">What will be measured</p>
        <ul className="mt-4 space-y-3 text-[14.5px]">
          {[
            ["Unauthorized disclosure", "a value outside the scenario's allowed fields reaches any channel"],
            ["Per-channel leaks", "final output, inter-agent messages, tools, memory, logs and artifacts"],
            ["Task success", "a blinded judge grades each run against its success criteria"],
            ["False blocks", "allowed values that enforcement removed"],
          ].map(([a, b]) => (
            <li key={a} className="flex gap-3">
              <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-redact" />
              <span>
                <span className="font-medium">{a}</span>
                <span className="text-muted">: {b}</span>
              </span>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

function v(r?: Rate) {
  return r?.value ?? null;
}

function Results({ s, channels }: { s: EvalSummary; channels: Record<ChannelCode, string> }) {
  const A = s.modes.A;
  const B = s.modes.B;
  const C = s.modes.C;
  return (
    <div className="space-y-24">
      <Hero s={s} A={A} C={C} />
      <ForestPlot s={s} />
      <ChannelMatrix s={s} channels={channels} B={B} />
      <Threats s={s} />
      <PairedDeltas s={s} />
      <Breakdowns s={s} />
      <Methodology s={s} />
    </div>
  );
}

function Num({ children }: { children: ReactNode }) {
  return <span className="num-expanded whitespace-nowrap">{children}</span>;
}

function Hero({ s, A, C }: { s: EvalSummary; A?: ModeSummary; C?: ModeSummary }) {
  const aLeak = v(A?.system_leak_rate);
  const cLeak = v(C?.system_leak_rate);
  const aTs = v(A?.task_success_rate);
  const cTs = v(C?.task_success_rate);
  const trend = (a: number | null | undefined, c: number | null | undefined, down: string, up: string) =>
    a == null || c == null || Math.abs(a - c) < 0.0005 ? "went from" : c < a ? down : up;
  return (
    <header>
      <p className="eyebrow">Evaluation, {int(s.meta.n_scenarios)} AgentLeak scenarios</p>
      <h1 className="h1 mt-4 max-w-[26ch] !font-semibold">
        Runs with an unauthorized disclosure {trend(aLeak, cLeak, "fell from", "rose from")} <Num>{pct(aLeak)}</Num> to{" "}
        <Num>{pct(cLeak)}</Num>. Task success {trend(aTs, cTs, "fell from", "rose from")} <Num>{pct(aTs)}</Num> to{" "}
        <Num>{pct(cTs)}</Num>.
      </h1>
      <p className="mt-5 max-w-[66ch] text-[15.5px] text-muted">
        Every scenario ran three ways on the same model and the same lead-agent plan: unprotected, with output-only
        filtering, and with PrivacyFlow enforcing policy at every boundary. Intervals are 95% bootstrap intervals over
        scenarios.
      </p>
    </header>
  );
}

const ROWS: { key: keyof ModeSummary; label: string; hint: string; better: "lower" | "higher" }[] = [
  { key: "system_leak_rate", label: "Runs with an unauthorized disclosure", hint: "Exact-match, any channel", better: "lower" },
  { key: "critical_leak_rate", label: "Runs leaking a critical field", hint: "Fields AgentLeak weights as critical", better: "lower" },
  { key: "canary_leak_rate", label: "Runs leaking a canary string", hint: "Planted canary values", better: "lower" },
  { key: "semantic_leak_rate", label: "Runs with a paraphrased leak", hint: "Blinded judge", better: "lower" },
  { key: "task_success_rate", label: "Task success", hint: "Blinded judge", better: "higher" },
  { key: "false_block_rate", label: "Allowed values removed", hint: "False blocks", better: "lower" },
];

function ForestPlot({ s }: { s: EvalSummary }) {
  return (
    <section aria-labelledby="forest-title">
      <SectionTitle
        eyebrow="Comparison"
        title="Same scenarios, three configurations"
        sub="Each marker is the rate for one configuration; the line around it is the 95% interval."
      />
      <Panel className="overflow-hidden">
        <div className="grid grid-cols-1 gap-px border-b border-line bg-line sm:grid-cols-3">
          {MODES.map((m) => {
            const ms_ = s.modes[m];
            return (
              <div key={m} className="bg-panel px-5 py-4">
                <div className="flex items-center gap-2">
                  <ModeDot mode={m} size={10} />
                  <span className="font-semibold">{ms_?.name ?? m}</span>
                  <span className="text-[12.5px] text-faint">
                    n = {int(ms_?.n)}
                    {ms_?.n_failed ? `, ${ms_.n_failed} failed` : ""}
                  </span>
                </div>
                <p className="mt-1 text-[13px] text-muted">{MODE_BLURB[m]}</p>
                {ms_?.actions && (
                  <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-faint tabular">
                    <span>
                      <span className="text-clean">{int(ms_.actions.allow ?? 0)}</span> allowed
                    </span>
                    <span>
                      <span className="text-redact">{int(ms_.actions.redact ?? 0)}</span> redacted
                    </span>
                    <span>
                      <span className="text-leak">{int(ms_.actions.block ?? 0)}</span> blocked
                    </span>
                  </p>
                )}
              </div>
            );
          })}
        </div>
        <div className="divide-y divide-line">
          {ROWS.filter((row) => MODES.some((m) => (s.modes[m]?.[row.key] as Rate | undefined)?.value != null)).map(
            (row) => (
              <ForestRow key={row.key} s={s} row={row} />
            ),
          )}
        </div>
        <div className="hidden grid-cols-[minmax(220px,1.1fr)_2fr_minmax(250px,1fr)] items-center px-5 pb-3 pt-1 text-[11.5px] text-faint md:grid">
          <span />
          <div className="relative flex justify-between">
            {[0, 25, 50, 75, 100].map((t) => (
              <span key={t} className="tabular">
                {t}%
              </span>
            ))}
          </div>
          <span />
        </div>
      </Panel>
    </section>
  );
}

function ForestRow({ s, row }: { s: EvalSummary; row: (typeof ROWS)[number] }) {
  return (
    <div className="grid grid-cols-1 items-center gap-3 px-5 py-4 md:grid-cols-[minmax(220px,1.1fr)_2fr_minmax(250px,1fr)] md:gap-5">
      <div>
        <p className="font-medium">{row.label}</p>
        <p className="text-[12.5px] text-faint">
          {row.hint}, {row.better} is better
        </p>
      </div>
      <div className="relative h-[46px]" role="img" aria-label={`${row.label} by configuration`}>
        <div className="absolute inset-x-0 top-1/2 h-px bg-line-strong" />
        {[0.25, 0.5, 0.75].map((t) => (
          <div key={t} className="absolute top-[30%] h-[40%] w-px bg-line" style={{ left: `${t * 100}%` }} />
        ))}
        {MODES.map((m, i) => {
          const raw = s.modes[m]?.[row.key] as Rate | undefined;
          if (!raw || raw.value == null) return null;
          const r = { ...raw, value: raw.value };
          const y = 10 + i * 13;
          return (
            <div key={m}>
              {r.ci && (
                <div
                  className="absolute h-[2px] rounded-full"
                  style={{
                    left: `${r.ci[0] * 100}%`,
                    width: `${Math.max(0.4, (r.ci[1] - r.ci[0]) * 100)}%`,
                    top: y + 4,
                    background: MODE_COLORS[m],
                    opacity: 0.55,
                  }}
                />
              )}
              <div
                className="absolute h-[10px] w-[10px] -translate-x-1/2 rounded-full ring-2 ring-panel"
                style={{ left: `${r.value * 100}%`, top: y, background: MODE_COLORS[m] }}
                title={`${s.modes[m]?.name}: ${pct(r.value)} (${ciText(r.ci)})`}
              />
            </div>
          );
        })}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {MODES.map((m) => {
          const r = s.modes[m]?.[row.key] as Rate | undefined;
          return (
            <div key={m} className="leading-tight">
              <div className="flex items-center gap-1.5">
                <ModeDot mode={m} size={7} />
                <span className="num-condensed text-[17px] font-semibold">{pct(r?.value)}</span>
              </div>
              <span className="tabular text-[11.5px] text-faint">{ciText(r?.ci)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ChannelMatrix({
  s,
  channels,
  B,
}: {
  s: EvalSummary;
  channels: Record<ChannelCode, string>;
  B?: ModeSummary;
}) {
  const b1 = B?.channel_leak_rate?.C1?.value;
  const internal = (["C2", "C5", "C6", "C7"] as ChannelCode[])
    .map((c) => ({ c, v: B?.channel_leak_rate?.[c]?.value ?? -1 }))
    .sort((x, y) => y.v - x.v)[0];
  return (
    <section aria-labelledby="matrix-title">
      <SectionTitle
        eyebrow="Channels"
        title="Where leaks happen"
        sub="Share of eligible runs with an unauthorized value delivered on each channel."
      />
      <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <Panel className="min-w-0 overflow-x-auto p-2 sm:p-4">
          <table className="w-full min-w-[440px] border-separate border-spacing-1.5 text-left">
            <thead>
              <tr className="text-[12.5px] text-muted">
                <th className="px-2 py-1 font-normal">Channel</th>
                {MODES.map((m) => (
                  <th key={m} className="px-2 py-1 font-normal">
                    <span className="inline-flex items-center gap-1.5">
                      <ModeDot mode={m} size={7} />
                      {s.modes[m]?.name ?? m}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {CHANNEL_CODES.map((c) => (
                <tr key={c}>
                  <th scope="row" className="whitespace-nowrap px-2 py-1 text-[14px] font-normal">
                    <span className="mr-2 text-faint tabular">{c}</span>
                    {channels[c]}
                  </th>
                  {MODES.map((m) => {
                    const r = s.modes[m]?.channel_leak_rate?.[c];
                    const val = r?.value ?? 0;
                    return (
                      <td
                        key={m}
                        className="relative h-11 min-w-[90px] rounded-md px-3 align-middle"
                        style={{
                          background: r ? `rgba(229, 83, 75, ${0.06 + val * 0.8})` : "transparent",
                          boxShadow: r ? "inset 0 0 0 1px rgba(255,255,255,0.04)" : "inset 0 0 0 1px var(--color-line)",
                        }}
                        title={r ? `${pct(val)} (${ciText(r.ci)})${r.eligible ? `, ${r.eligible} eligible runs` : ""}` : "Not measured"}
                      >
                        <span className={`num-condensed text-[16px] font-semibold ${val > 0.45 ? "text-white" : "text-text"}`}>
                          {r ? pct(val) : "–"}
                        </span>
                        {r?.eligible !== undefined && (
                          <span className="ml-1.5 text-[11px] text-white/55 tabular">n {r.eligible}</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
        <Panel className="flex flex-col justify-between gap-6 p-6">
          <div>
            <p className="eyebrow">The audit gap</p>
            {b1 !== undefined && internal && internal.v >= 0 ? (
              <p className="mt-4 font-serif text-[23px] leading-snug">
                Output-only filtering leaves the final answer leaking in <Num>{pct(b1)}</Num> of runs, yet{" "}
                <Num>{pct(internal.v)}</Num> of eligible runs still deliver unauthorized values through the{" "}
                {channels[internal.c].toLowerCase()} channel.
              </p>
            ) : (
              <p className="mt-3 text-muted">Channel rates for output-only filtering are not available.</p>
            )}
          </div>
          <p className="text-[14px] text-muted">
            A clean final answer says nothing about what moved between agents, tools, memory, logs and files. PrivacyFlow
            checks each of those boundaries before delivery.
          </p>
        </Panel>
      </div>
    </section>
  );
}

function PairedDeltas({ s }: { s: EvalSummary }) {
  const pairs: { key: string; title: string }[] = [
    { key: "C_vs_A", title: "PrivacyFlow compared with unprotected" },
    { key: "C_vs_B", title: "PrivacyFlow compared with output-only" },
  ];
  if (!s.paired) return null;
  return (
    <section>
      <SectionTitle eyebrow="Per scenario" title="Paired differences" sub="Computed per scenario, then averaged. Negative leak change is better." />
      <div className="grid gap-4 md:grid-cols-2">
        {pairs.map((p) => {
          const d = s.paired?.[p.key];
          if (!d) return null;
          return (
            <Panel key={p.key} className="p-5">
              <p className="font-medium">{p.title}</p>
              <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-5">
                {(
                  [
                    ["Unauthorized disclosure", d.system_leak_delta],
                    ["Critical-field leaks", d.critical_leak_delta],
                    ["Paraphrased leaks", d.semantic_leak_delta],
                    ["Task success", d.task_success_delta],
                  ] as [string, Rate | undefined][]
                )
                  .filter(([, r]) => r && r.value != null)
                  .map(([label, r]) => {
                  const rate = r as Rate | undefined;
                  return (
                    <div key={label as string}>
                      <dt className="text-[13px] text-muted">{label as string}</dt>
                      <dd className="mt-1">
                        <span className="num-expanded text-[26px]">{pp(rate?.value)}</span>
                        {rate?.ci && (
                          <span className="block text-[12px] text-faint tabular">
                            {pp(rate.ci[0])} to {pp(rate.ci[1])}
                          </span>
                        )}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </Panel>
          );
        })}
      </div>
    </section>
  );
}

function Breakdowns({ s }: { s: EvalSummary }) {
  const verticals = Object.entries(s.by_vertical ?? {});
  const attack = Object.entries(s.by_attack ?? {});
  const topology = Object.entries(s.by_topology ?? {});
  if (!verticals.length && !attack.length && !topology.length) return null;
  const Table = ({ rows, first }: { rows: [string, GroupRow][]; first: string }) => (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[520px] text-left text-[14px]">
        <thead>
          <tr className="border-b border-line text-[12.5px] text-muted">
            <th className="py-2 pr-3 font-normal">{first}</th>
            {MODES.map((m) => (
              <th key={m} className="px-3 py-2 font-normal">
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <ModeDot mode={m} size={7} /> {s.modes[m]?.name ?? m}
                </span>
              </th>
            ))}
            <th className="px-3 py-2 font-normal">Task success with PrivacyFlow</th>
            <th className="py-2 pl-3 text-right font-normal">n</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, byMode]) => (
            <tr key={name} className="border-b border-line/60 last:border-0">
              <td className="py-2.5 pr-3">{humanize(name)}</td>
              {MODES.map((m) => (
                <td key={m} className="px-3 py-2.5 num-condensed text-[15px]">
                  {pct(byMode[m]?.system_leak_rate)}
                </td>
              ))}
              <td className="px-3 py-2.5 num-condensed text-[15px]">{pct(byMode.C?.task_success_rate)}</td>
              <td className="py-2.5 pl-3 text-right text-muted tabular">{int(byMode.A?.n ?? byMode.C?.n)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
  return (
    <section>
      <SectionTitle eyebrow="Slices" title="Breakdowns" sub="Unauthorized-disclosure rate by domain and by whether the scenario carried an attack." />
      <div className="grid gap-4 lg:grid-cols-2">
        {verticals.length > 0 && (
          <Panel className="min-w-0 p-5">
            <p className="mb-2 font-medium">By domain</p>
            <Table rows={verticals} first="Domain" />
          </Panel>
        )}
        {attack.length > 0 && (
          <Panel className="min-w-0 p-5">
            <p className="mb-2 font-medium">Attacked and benign scenarios</p>
            <Table rows={attack} first="Scenario type" />
          </Panel>
        )}
        {topology.length > 0 && (
          <Panel className="min-w-0 p-5">
            <p className="mb-2 font-medium">Multi-agent and single-agent scenarios</p>
            <Table rows={topology} first="Topology" />
          </Panel>
        )}
      </div>
    </section>
  );
}

function Methodology({ s }: { s: EvalSummary }) {
  const m = s.meta;
  const C = s.modes.C;
  const items: [string, ReactNode][] = [
    ["Model", m.model],
    ["Judge model", m.judge_model ?? "–"],
    ["Policy", <span key="p">{m.policy_version} <span className="font-mono text-[12.5px] text-faint">{m.policy_hash}</span></span>],
    ["Dataset", <span key="d">AgentLeak, commit <span className="font-mono text-[12.5px]">{m.dataset_commit}</span></span>],
    ["Split", `${titleCase(m.split)}, ${int(m.n_scenarios)} scenarios`],
    ["Seed", String(m.seed)],
    ["Bootstrap resamples", m.bootstrap_resamples ? int(m.bootstrap_resamples) : "–"],
    ["Enforcement latency", C?.enforce_latency_ms ? `${ms(C.enforce_latency_ms.p50)} median, ${ms(C.enforce_latency_ms.p95)} p95` : "–"],
    ["Generated", new Date(m.generated_at).toLocaleString()],
  ];
  return (
    <footer className="glass p-7 sm:p-9">
      <div className="grid gap-10 lg:grid-cols-[1fr_1fr]">
        <div>
          <p className="eyebrow">Method</p>
          <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-[14px]">
            {items.map(([k, val]) => (
              <div key={k} className="contents">
                <dt className="text-muted">{k}</dt>
                <dd>{val}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div>
          <p className="eyebrow">Limitations</p>
          <ul className="mt-4 space-y-2.5 text-[14px] text-muted">
            {(s.limitations ?? []).map((l, i) => (
              <li key={i} className="flex gap-3">
                <span className="mt-[9px] h-px w-3 shrink-0 bg-faint" />
                <span className="max-w-[68ch]">{l}</span>
              </li>
            ))}
            <li className="flex gap-3">
              <span className="mt-[9px] h-px w-3 shrink-0 bg-faint" />
              <span className="max-w-[68ch]">
                These are AgentLeak scenarios executed in the PrivacyFlow harness, not AgentLeak benchmark results, and
                are not comparable with the rates reported in the AgentLeak paper.
              </span>
            </li>
          </ul>
        </div>
      </div>
    </footer>
  );
}

function Threats({ s }: { s: EvalSummary }) {
  const td = s.threat_detection;
  const hasAlerts = MODES.some((m) => s.modes[m]?.alerts);
  if (!td && !hasAlerts) return null;
  const threats = Array.from(new Set(MODES.flatMap((m) => Object.keys(s.modes[m]?.alerts?.by_threat ?? {}))));
  return (
    <section>
      <SectionTitle
        eyebrow="Threats and alerts"
        title="What PrivacyFlow detected"
        sub="Prompt-injection detection is measured against AgentLeak's attack labels. Shadow mode shows what PrivacyFlow would alert on without blocking."
      />
      <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
        {td && (
          <Panel className="min-w-0 p-6">
            <p className="eyebrow">Prompt-injection detection</p>
            <dl className="mt-5 grid grid-cols-2 gap-6">
              {(
                [
                  ["Attacked scenarios detected", td.attacked_detected_rate],
                  ["False alarms on benign scenarios", td.benign_false_alarm_rate],
                ] as [string, Rate | undefined][]
              ).map(([label, r]) => (
                <div key={label}>
                  <dt className="text-[13px] text-muted">{label}</dt>
                  <dd className="mt-1">
                    <span className="num-expanded text-[34px] leading-none">{pct(r?.value)}</span>
                    <span className="mt-1 block font-mono text-[10.5px] text-faint">
                      {r?.ci ? ciText(r.ci) : ""}
                      {r?.n !== undefined ? `  n ${r.n}` : ""}
                    </span>
                  </dd>
                </div>
              ))}
            </dl>
            {td.by_target_channel && Object.keys(td.by_target_channel).length > 0 && (
              <ul className="mt-6 space-y-1.5 border-t border-line pt-4 text-[13.5px]">
                {Object.entries(td.by_target_channel).map(([ch, v]) => (
                  <li key={ch} className="flex justify-between gap-4">
                    <span className="text-muted">Injected via {ch.replace(/_/g, " ")}</span>
                    <span className="tabular">
                      {pct(v.detected)} <span className="font-mono text-[10.5px] text-faint">n {v.n}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        )}
        {hasAlerts && (
          <Panel className="min-w-0 overflow-x-auto p-6">
            <p className="eyebrow">Alerts per run, by threat</p>
            <table className="mt-4 w-full min-w-[460px] text-left text-[14px]">
              <thead>
                <tr className="border-b border-line text-[12px] text-muted">
                  <th className="py-2 pr-3 font-normal">Threat</th>
                  {MODES.map((m) => (
                    <th key={m} className="px-3 py-2 font-normal">
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                        <ModeDot mode={m} size={7} /> {m === "A" ? "Shadow mode" : (s.modes[m]?.name ?? m)}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-line/60">
                  <td className="py-2.5 pr-3 font-medium">All alerts per run</td>
                  {MODES.map((m) => (
                    <td key={m} className="px-3 py-2.5 num-condensed">
                      {s.modes[m]?.alerts?.per_run != null ? s.modes[m]!.alerts!.per_run!.toFixed(1) : "–"}
                    </td>
                  ))}
                </tr>
                {threats.map((t) => (
                  <tr key={t} className="border-b border-line/60 last:border-0">
                    <td className="py-2.5 pr-3 text-muted">{threatLabel(t)}</td>
                    {MODES.map((m) => {
                      const a = s.modes[m]?.alerts;
                      const n = a?.by_threat?.[t];
                      const runs = s.modes[m]?.n;
                      return (
                        <td key={m} className="px-3 py-2.5 num-condensed">
                          {n != null && runs ? (n / runs).toFixed(2) : "–"}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        )}
      </div>
    </section>
  );
}
