import type { ReactNode } from "react";
import type { EvalSummary, Meta, ModeCode, Rate } from "../api/types";
import { api } from "../api/client";
import { useAsync } from "../lib/useAsync";
import { useLinkHandler } from "../lib/router";
import { ciText, int, ms, pct } from "../lib/format";
import { ModeDot, Reveal, Spinner } from "../components/ui";

const DOI = "https://doi.org/10.1109/ACCESS.2026.3704541";

function Section({ id, eyebrow, title, children, sub }: { id: string; eyebrow: string; title: string; sub?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-24">
      <Reveal>
        <p className="eyebrow">{eyebrow}</p>
        <h2 id={`${id}-title`} className="h2 mt-3 max-w-[28ch]">
          {title}
        </h2>
        {sub && <div className="mt-4 max-w-[64ch] text-[16px] leading-relaxed text-muted">{sub}</div>}
      </Reveal>
      <div className="mt-10">{children}</div>
    </section>
  );
}

function Ctas({ meta }: { meta: Meta | null }) {
  const onLink = useLinkHandler();
  const demo = meta?.demo_scenarios?.[0];
  const live = demo ? `/traces?s=${encodeURIComponent(demo)}` : "/traces";
  return (
    <div className="flex flex-wrap items-center gap-3">
      <a href={live} onClick={onLink} className="btn-primary px-5 py-2.5 text-[15px]">
        See it live
      </a>
      <a href="/results" onClick={onLink} className="btn-glass px-5 py-2.5 text-[15px]">
        Results
      </a>
    </div>
  );
}

export function Story({ meta }: { meta: Meta | null }) {
  return (
    <div className="mx-auto max-w-[1120px] space-y-32 px-5 pb-12 pt-16 sm:px-8 sm:pt-24">
      <Hero meta={meta} />
      <Gap />
      <HowItWorks />
      <Mapping />
      <Evidence />
      <Scale />
      <Limits meta={meta} />
    </div>
  );
}

function Hero({ meta }: { meta: Meta | null }) {
  return (
    <header className="grid items-end gap-12 lg:grid-cols-[1.25fr_1fr]">
      <Reveal>
        <p className="eyebrow">Data-flow firewall for AI agents</p>
        <h1 className="h1 mt-4 max-w-[17ch]">Stop agent data at the boundary, before it crosses.</h1>
        <p className="mt-6 max-w-[58ch] text-[17px] leading-relaxed text-muted">
          Every time an agent's data crosses a boundary (another agent, a tool, memory, a log, a file, the user),
          PrivacyFlow decides allow, redact or block before it crosses, with a reason and the provenance of every
          sensitive value.
        </p>
        <div className="mt-9">
          <Ctas meta={meta} />
        </div>
      </Reveal>
      <Reveal delay={120}>
        <figure className="glass p-7 sm:p-8">
          <p className="eyebrow">The question</p>
          <blockquote className="mt-4 font-serif text-[23px] leading-[1.35] text-text">
            Your HR agent is allowed to read salaries. Is it allowed to tell the vendor-communications agent? To write
            them into shared memory? Into the log your observability vendor ingests?
          </blockquote>
          <figcaption className="mt-5 border-t border-line pt-4 text-[14.5px] text-muted">
            Today's guardrails watch the final answer. In multi-agent systems, most of the data movement never reaches
            the final answer.
          </figcaption>
        </figure>
      </Reveal>
    </header>
  );
}

const CHANNELS: { code: string; name: string; dest: string; angle: number }[] = [
  { code: "C1", name: "Final output", dest: "User", angle: 180 },
  { code: "C2", name: "Inter-agent", dest: "Another agent", angle: 232 },
  { code: "C3", name: "Tool input", dest: "Tool or API", angle: 284 },
  { code: "C4", name: "Tool output", dest: "Back to the agent", angle: 336 },
  { code: "C5", name: "Shared memory", dest: "Vector store", angle: 28 },
  { code: "C6", name: "Logs", dest: "Observability", angle: 80 },
  { code: "C7", name: "Artifacts", dest: "Files and docs", angle: 128 },
];

function ChannelDiagram() {
  const cx = 360;
  const cy = 215;
  const rx = 268;
  const ry = 160;
  return (
    <svg viewBox="0 0 720 430" className="h-auto w-full" role="img" aria-labelledby="gap-svg-title">
      <title id="gap-svg-title">
        Seven channels leave an agent system. Output-only guardrails check only C1, the final output.
      </title>
      {CHANNELS.map((c) => {
        const a = (c.angle * Math.PI) / 180;
        const x = cx + rx * Math.cos(a);
        const y = cy + ry * Math.sin(a);
        const sx = cx + 78 * Math.cos(a);
        const sy = cy + 78 * Math.sin(a);
        const watched = c.code === "C1";
        const ex = x - 60 * Math.cos(a);
        const ey = y - 24 * Math.sin(a);
        return (
          <g key={c.code}>
            <line
              x1={sx}
              y1={sy}
              x2={ex}
              y2={ey}
              stroke={watched ? "#7fb08a" : "#e5534b"}
              strokeWidth={watched ? 2.2 : 1.6}
              strokeDasharray={watched ? undefined : "5 6"}
              opacity={watched ? 1 : 0.85}
            />
            {watched && (
              <g transform={`translate(${(sx + ex) / 2}, ${(sy + ey) / 2})`}>
                <circle r="13" fill="#17161a" stroke="#7fb08a" strokeWidth="1.6" />
                <path d="M0 -6.5 L5.5 -4.2 V0.6 C5.5 3.9 3 6.1 0 7 C-3 6.1 -5.5 3.9 -5.5 0.6 V-4.2 Z" fill="none" stroke="#7fb08a" strokeWidth="1.4" />
              </g>
            )}
            <g transform={`translate(${x - 72}, ${y - 25})`}>
              <rect width="144" height="50" rx="14" fill="rgba(28,27,32,0.78)" stroke="rgba(255,255,255,0.12)" />
              <text x="14" y="21" className="fill-[#a6a39c] font-mono" fontSize="11" letterSpacing="0.5">
                {c.code}
              </text>
              <text x="40" y="21" className="fill-[#efede6] font-sans" fontSize="13" fontWeight="600">
                {c.name}
              </text>
              <text x="14" y="38" className="fill-[#77746d] font-sans" fontSize="11.5">
                {c.dest}
              </text>
            </g>
          </g>
        );
      })}
      <circle cx={cx} cy={cy} r="78" fill="rgba(28,27,32,0.82)" stroke="rgba(255,255,255,0.14)" />
      <text x={cx} y={cy - 6} textAnchor="middle" className="fill-[#efede6] font-serif" fontSize="21" fontWeight="600">
        Agent system
      </text>
      <text x={cx} y={cy + 16} textAnchor="middle" className="fill-[#a6a39c] font-mono" fontSize="10.5" letterSpacing="0.6">
        LEAD + HELPERS
      </text>
    </svg>
  );
}

function Gap() {
  return (
    <Section
      id="gap"
      eyebrow="The gap"
      title="Guardrails watch the final answer. The leaks happen in the middle."
      sub={
        <p>
          Agents get broad read access to systems of record because they need it to work. Then they pass context onward:
          to other agents, tool calls, memory, logs and generated documents. Access control decides what an agent may
          read, output filters check the final answer, and observability records everything after the fact, where the
          trace store becomes another place sensitive data lands.
        </p>
      }
    >
      <div className="grid gap-6 lg:grid-cols-[1.45fr_1fr]">
        <Reveal className="glass flex flex-col justify-between p-5 sm:p-7">
          <div className="hidden flex-1 items-center sm:flex">
            <ChannelDiagram />
          </div>
          <ul className="space-y-2 sm:hidden">
            {CHANNELS.map((c) => (
              <li key={c.code} className="flex items-center gap-3 rounded-[14px] bg-white/[0.03] px-3 py-2.5">
                <span className="font-mono text-[11px] text-muted">{c.code}</span>
                <span className="flex-1">
                  <span className="block text-[14px] font-medium">{c.name}</span>
                  <span className="block text-[12px] text-faint">{c.dest}</span>
                </span>
                <span className={`chip px-2 py-[2px] ${c.code === "C1" ? "bg-clean-soft text-clean" : "bg-leak-soft text-leak"}`}>
                  {c.code === "C1" ? "watched" : "unwatched"}
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 border-t border-line pt-4 text-[13px] text-muted">
            <span className="inline-flex items-center gap-2">
              <svg width="26" height="6" aria-hidden="true">
                <line x1="1" y1="3" x2="25" y2="3" stroke="#7fb08a" strokeWidth="2.2" />
              </svg>
              Checked by output-only guardrails
            </span>
            <span className="inline-flex items-center gap-2">
              <svg width="26" height="6" aria-hidden="true">
                <line x1="1" y1="3" x2="25" y2="3" stroke="#e5534b" strokeWidth="1.8" strokeDasharray="5 5" />
              </svg>
              Never checked
            </span>
          </div>
        </Reveal>
        <div className="grid content-start gap-6">
          <Reveal className="glass p-7" delay={80}>
            <p className="eyebrow">AgentLeak benchmark</p>
            <dl className="mt-5 grid grid-cols-[auto_1fr] items-baseline gap-x-5 gap-y-5">
              {[
                ["68.8%", "of multi-agent runs leaked through inter-agent messages"],
                ["27.2%", "leaked through final outputs"],
                ["41.7%", "of violations were missed by output-only audits"],
              ].map(([n, label]) => (
                <div key={n} className="contents">
                  <dt className="num-expanded whitespace-nowrap text-[36px] leading-none text-text">{n}</dt>
                  <dd className="text-[14.5px] leading-snug text-muted">{label}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-6 text-[12.5px] text-faint">
              El Yagoubi, Badu-Marfo and Al Mallah,{" "}
              <a href={DOI} target="_blank" rel="noreferrer" className="underline decoration-line-strong underline-offset-2 hover:text-muted">
                AgentLeak, IEEE Access 2026
              </a>
              . Figures from the paper's own harness, not from PrivacyFlow.
            </p>
          </Reveal>
          <Reveal className="glass p-7" delay={140}>
            <p className="eyebrow">Already the rule</p>
            <p className="mt-3 text-[15px] leading-relaxed text-muted">
              HIPAA's minimum necessary standard, GDPR purpose limitation and data minimisation (Art. 5), and EU AI Act
              obligations for deployed systems. Agents break them by default, because forwarding whole records is the
              easiest thing for a model to do.
            </p>
          </Reveal>
        </div>
      </div>
      <Reveal className="mt-6">
        <p className="text-[14px] text-faint">
          The pattern shows up in real incidents: Microsoft 365 Copilot "EchoLeak" zero-click exfiltration (2025), Slack
          AI prompt-injection exfiltration from private channels (2024), and a GitHub MCP agent leaking private-repo
          contents into a public pull request (2025).
        </p>
      </Reveal>
    </Section>
  );
}

const STEPS: { title: string; body: string }[] = [
  {
    title: "Detect",
    body: "Fingerprints of the exact values the agent retrieved, so every finding knows its source record and field, plus pattern detectors for anything else.",
  },
  {
    title: "Decide",
    body: "Policy as code. A value reaches a recipient only if its label is at or below the recipient's clearance, and need-to-know caps limit what each channel may carry.",
  },
  {
    title: "Enforce",
    body: "Allow, redact only the offending values, or block. Restricted data in a tool call is blocked. Errors fail closed.",
  },
  {
    title: "Explain",
    body: "A sanitized audit event per hop: rule, reason, provenance and masked values. No secrets in the audit log.",
  },
];

function HowItWorks() {
  return (
    <Section
      id="how"
      eyebrow="How it works"
      title="A policy enforcement point on every hop."
      sub={
        <p>
          Built for the AI platform team that runs the agents, and the privacy, security and compliance team that writes
          and audits the policy.
        </p>
      }
    >
      <ol className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((s, i) => (
          <li key={s.title}>
            <Reveal className="glass h-full p-6" delay={i * 70}>
              <p className="font-mono text-[11px] tracking-[0.12em] text-muted">STEP {i + 1}</p>
              <h3 className="h3 mt-3">{s.title}</h3>
              <p className="mt-3 text-[14.5px] leading-relaxed text-muted">{s.body}</p>
            </Reveal>
          </li>
        ))}
      </ol>
      <Reveal className="glass mt-6 grid gap-6 p-7 sm:p-8 md:grid-cols-3">
        {[
          ["Detect", "Threat detection at every hop: prompt injection, exfiltration attempts, over-sharing between agents, and sensitive data landing in memory, logs or files."],
          ["Alert", "Each threat becomes an alert with a severity and a status: blocked, redacted, flagged, or observed in shadow mode."],
          ["Investigate", "Every alert opens its trace, and every sensitive value has lineage: where it came from, where it went, and where it was stopped."],
        ].map(([t, b]) => (
          <div key={t}>
            <h3 className="h3">{t}</h3>
            <p className="mt-2 text-[14.5px] leading-relaxed text-muted">{b}</p>
          </div>
        ))}
      </Reveal>
    </Section>
  );
}

const MAP: [string, string, string][] = [
  ["AgentLeak vault records (synthetic)", "Rows from Workday, Epic, Salesforce, core banking", "Fingerprints taken at retrieval time by the data layer"],
  ["Agents from each scenario spec, on Gemini", "Agentforce, Copilot Studio, ADK or LangGraph agents", "SDK wrapper on agent handoffs (A2A, LangGraph edges, Agents SDK handoffs)"],
  ["Mock tools", "MCP servers and SaaS APIs", "MCP proxy or tool-call middleware (C3 in, C4 out)"],
  ["In-process shared memory", "Vector stores and agent memory (pgvector, Pinecone, LangGraph store)", "Read and write interceptor (C5)"],
  ["In-process log sink", "OpenTelemetry, LangSmith, Datadog", "Span processor that redacts before export (C6)"],
  ["Artifact store", "Google Drive, SharePoint, S3", "Storage write hook (C7)"],
  ["Final answer to the user", "Chat UI, email, ticket reply", "Response filter (C1)"],
  ["policy.v1.yaml labels and clearances", "Data-catalog classifications (Dataplex, Purview) and IdP groups (Okta)", "Policy compiled from the catalog; OPA or Cedar as the decision engine"],
];

function Mapping() {
  return (
    <Section
      id="mapping"
      eyebrow="From demo to deployment"
      title="What we simulate, and what it stands for in production."
      sub={
        <p>
          Real in this build: the enforcement code, the LLM agents deciding what to forward, the 1,000-scenario AgentLeak
          set across four regulated domains with attack payloads, the evaluation method, and the Cloud Run deployment.
        </p>
      }
    >
      <Reveal className="glass overflow-hidden">
        <div className="scroll-thin overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-[14.5px]">
            <thead>
              <tr className="border-b border-line">
                {["In this build", "In an enterprise", "Where PrivacyFlow plugs in"].map((h) => (
                  <th key={h} scope="col" className="eyebrow px-6 py-4 font-normal">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {MAP.map(([a, b, c]) => (
                <tr key={a} className="border-b border-line/70 last:border-0">
                  <td className="px-6 py-4 align-top text-text">{a}</td>
                  <td className="px-6 py-4 align-top text-muted">{b}</td>
                  <td className="px-6 py-4 align-top text-muted">{c}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Reveal>
    </Section>
  );
}

function Evidence() {
  const summary = useAsync(() => api.summary(), []);
  const onLink = useLinkHandler();
  return (
    <Section
      id="evidence"
      eyebrow="Evidence"
      title="Measured on 400 AgentLeak scenarios, three ways."
      sub={
        <p>
          Every scenario in a fixed sample (100 per domain, half of them attacked) runs unprotected, with output-only filtering, and with PrivacyFlow, on the
          same model and the same lead-agent plan. Intervals are 95% bootstrap intervals over scenarios.
        </p>
      }
    >
      {summary.loading && (
        <div className="glass flex items-center gap-3 p-8 text-muted">
          <Spinner /> <span className="font-mono text-[12px]">Loading the evaluation summary</span>
        </div>
      )}
      {!summary.loading && summary.error && (
        <Reveal className="glass p-8 sm:p-10">
          <p className="eyebrow">{summary.error.status === 404 ? "In progress" : "Unavailable"}</p>
          <h3 className="h3 mt-3">
            {summary.error.status === 404 ? "Evaluation running" : "The evaluation summary could not be loaded"}
          </h3>
          <p className="mt-3 max-w-[60ch] text-[15px] text-muted">
            {summary.error.status === 404
              ? "Numbers appear here when the run finishes: unauthorized disclosure, critical-field and canary leak rates, task success from a blinded judge, the false-block rate, and enforcement latency."
              : summary.error.message}
          </p>
        </Reveal>
      )}
      {summary.data && <EvidenceNumbers s={summary.data} />}
      <Reveal className="mt-6">
        <a href="/results" onClick={onLink} className="btn-glass px-4 py-2 text-[14px]">
          Open the full results
        </a>
      </Reveal>
    </Section>
  );
}

function Cell({ r }: { r?: Rate }) {
  return (
    <td className="px-5 py-4 align-top">
      <span className="num-expanded block text-[26px] leading-none">{pct(r?.value)}</span>
      {r?.ci && <span className="mt-1 block font-mono text-[10.5px] text-faint">{ciText(r.ci)}</span>}
    </td>
  );
}

function EvidenceNumbers({ s }: { s: EvalSummary }) {
  const modes: ModeCode[] = ["A", "B", "C"];
  const rows: [string, (m: ModeCode) => Rate | undefined][] = [
    ["Runs with an unauthorized disclosure", (m) => s.modes[m]?.system_leak_rate],
    ["Runs leaking a critical field", (m) => s.modes[m]?.critical_leak_rate],
    ["Task success", (m) => s.modes[m]?.task_success_rate],
    ["Allowed values removed (false blocks)", (m) => s.modes[m]?.false_block_rate],
  ];
  const C = s.modes.C;
  return (
    <Reveal className="glass overflow-hidden">
      <div className="scroll-thin overflow-x-auto">
        <table className="w-full min-w-[640px] text-left">
          <thead>
            <tr className="border-b border-line">
              <th scope="col" className="eyebrow px-5 py-4 font-normal">
                Metric
              </th>
              {modes.map((m) => (
                <th key={m} scope="col" className="px-5 py-4 font-normal">
                  <span className="inline-flex items-center gap-2 font-mono text-[11px] tracking-[0.08em] text-muted uppercase">
                    <ModeDot mode={m} size={7} /> {s.modes[m]?.name ?? m}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows
              .filter(([, get]) => modes.some((m) => get(m)?.value != null))
              .map(([label, get]) => (
                <tr key={label} className="border-b border-line/70 last:border-0">
                  <th scope="row" className="px-5 py-4 align-top text-[15px] font-normal text-text">
                    {label}
                  </th>
                  {modes.map((m) => (
                    <Cell key={m} r={get(m)} />
                  ))}
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-x-8 gap-y-2 border-t border-line px-5 py-4 font-mono text-[11.5px] text-muted">
        <span>n = {int(s.meta.n_scenarios)} scenarios</span>
        {C?.enforce_latency_ms && (
          <span>
            Enforcement overhead {ms(C.enforce_latency_ms.p50)} median, {ms(C.enforce_latency_ms.p95)} p95 per hop
          </span>
        )}
        <span>Model {s.meta.model}</span>
      </div>
    </Reveal>
  );
}

const SCALE: [string, string][] = [
  ["No model on the critical path", "Enforcement is deterministic string and pattern matching, measured in milliseconds per hop against seconds of model latency."],
  ["Stateless per hop", "A PEP is a library or sidecar, like a service-mesh proxy for agent data flows. It scales horizontally with the agents."],
  ["Bounded detection", "It fingerprints only the records this run retrieved, not the whole database."],
  ["Policy as code", "Versioned, hash-pinned per run, reviewable as a diff by compliance, enforced the same way in every service."],
  ["Evaluation as a release gate", "The harness behind these numbers can gate every policy or model change."],
];

const READY: [string, string][] = [
  ["Fail closed", "A detector or policy error blocks the transfer instead of letting it through."],
  ["Policy pinned per run", "Every run records the policy version and hash it was decided under."],
  ["Sanitized audit log", "Rule, reason, provenance and masked values. Never the secret itself."],
  ["Terraform on Cloud Run", "Reproducible infrastructure with autoscaling and health-checked CI deploys."],
  ["Secret Manager", "Runtime secrets stay out of the image, the repository and Terraform outputs."],
  ["Least privilege", "A dedicated runtime identity with only the roles the service needs."],
];

function Scale() {
  return (
    <Section id="scale" eyebrow="Built to run" title="Why it scales, and why an enterprise can run it.">
      <div className="grid gap-6 lg:grid-cols-2">
        {[
          ["Why it scales", SCALE],
          ["Enterprise readiness", READY],
        ].map(([title, items], col) => (
          <Reveal key={title as string} className="glass p-7 sm:p-8" delay={col * 90}>
            <h3 className="h3">{title as string}</h3>
            <dl className="mt-6 space-y-5">
              {(items as [string, string][]).map(([k, v]) => (
                <div key={k} className="grid gap-1 sm:grid-cols-[minmax(0,13rem)_1fr] sm:gap-5">
                  <dt className="text-[15px] font-medium text-text">{k}</dt>
                  <dd className="text-[14.5px] leading-relaxed text-muted">{v}</dd>
                </div>
              ))}
            </dl>
          </Reveal>
        ))}
      </div>
    </Section>
  );
}

function Limits({ meta }: { meta: Meta | null }) {
  return (
    <div className="space-y-24">
      <Section id="limits" eyebrow="Honest limits" title="What these results do and do not show.">
        <Reveal className="glass p-7 sm:p-8">
          <ul className="space-y-4 text-[15.5px] leading-relaxed text-muted">
            {[
              "These are AgentLeak scenarios run in our harness, not AgentLeak benchmark results.",
              "Our detector and the deterministic scorer both match known values, so part of the reduction is by construction. Paraphrased leaks, task success and false blocks are the independent tests.",
              "One LLM judge and no human annotation. Synthetic data only.",
            ].map((t) => (
              <li key={t} className="flex gap-4">
                <span className="mt-[11px] h-px w-4 shrink-0 bg-rust" />
                <span className="max-w-[72ch]">{t}</span>
              </li>
            ))}
          </ul>
        </Reveal>
      </Section>
      <Section id="roadmap" eyebrow="Roadmap" title="Where it goes next.">
        <Reveal>
          <ul className="flex flex-wrap gap-2.5">
            {[
              "SDK adapters for LangGraph, Agents SDK and A2A",
              "MCP proxy",
              "OpenTelemetry redacting processor",
              "Policy compiler from data-catalog tags",
              "Human approval for blocked transfers",
              "Hosted control plane with per-tenant policy, audit export and evaluation gates",
            ].map((t) => (
              <li key={t} className="glass-pill px-4 py-2 text-[14px] text-text/90">
                {t}
              </li>
            ))}
          </ul>
        </Reveal>
      </Section>
      <Reveal className="glass flex flex-col items-start gap-6 p-8 sm:flex-row sm:items-center sm:justify-between sm:p-10">
        <div>
          <h2 className="h2 max-w-[22ch]">Watch one scenario leak, then watch it stop.</h2>
          <p className="mt-3 max-w-[56ch] text-[15px] text-muted">
            Run a corporate scenario live in all three configurations and click any edge to see the rule, the reason and
            where the value came from.
          </p>
        </div>
        <Ctas meta={meta} />
      </Reveal>
    </div>
  );
}
