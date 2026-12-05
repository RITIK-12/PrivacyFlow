import { useMemo, useState } from "react";
import { api } from "../api/client";
import { useAsync } from "../lib/useAsync";
import { ClearanceMeter, ErrorBlock, LoadingBlock, Panel, SectionTitle } from "../components/ui";
import { IconSearch } from "../components/Icons";
import { RuleChip } from "../trace/EventDetail";
import { CLEARANCE_ORDER, clearanceLevel, humanize } from "../lib/format";

const CHANNEL_NAMES: Record<string, string> = {
  C1: "Final output",
  C2: "Inter-agent message",
  C3: "Tool input",
  C4: "Tool output",
  C5: "Shared memory",
  C6: "Logs",
  C7: "Artifacts",
};

const RECIPIENT_NAMES: Record<string, string> = {
  user: "Requesting user",
  log: "Log sink",
  artifact: "Artifact store",
  memory: "Shared memory",
  tool: "Tools",
};

export function IamIdentities() {
  const iam = useAsync(() => api.iam(), []);
  const tiers = ["public", "internal", "confidential", "restricted"];
  return (
    <section>
      <SectionTitle
        eyebrow="Google Cloud IAM"
        title="Agent identities"
        sub="Each agent runs as a real service account. The data lives in four IAM-protected buckets, one per sensitivity tier. IAM decides which tiers an identity can read; PrivacyFlow makes sure no agent receives, through any channel, what IAM would not let it read."
      />
      {iam.loading && <LoadingBlock label="Asking IAM" />}
      {iam.data && !iam.data.enabled && (
        <Panel as="div" className="p-5 text-[14px] text-muted">{iam.data.reason || "IAM is not enabled in this environment."}</Panel>
      )}
      {iam.data && iam.data.enabled && (
        <Panel as="div" className="overflow-x-auto p-0">
          <table className="w-full min-w-[640px] text-left text-[14px]">
            <thead>
              <tr className="border-b border-white/[0.06] text-[11px] uppercase tracking-[0.1em] text-faint">
                <th className="px-5 py-3 font-mono font-normal">Identity</th>
                <th className="px-5 py-3 font-mono font-normal">IAM principal</th>
                <th className="px-5 py-3 font-mono font-normal">Readable tiers (from IAM)</th>
                <th className="px-5 py-3 font-mono font-normal">Clearance</th>
              </tr>
            </thead>
            <tbody>
              {(iam.data.identities || []).map((id) => (
                <tr key={id.name} className="border-b border-white/[0.04] last:border-0">
                  <td className="px-5 py-3 font-serif text-[16px] capitalize">{id.name}</td>
                  <td className="px-5 py-3 font-mono text-[12px] text-muted">{id.principal}</td>
                  <td className="px-5 py-3">
                    <span className="flex flex-wrap gap-1.5">
                      {tiers.map((t) => {
                        const ok = (id.readable_tiers || []).includes(t);
                        return (
                          <span key={t} className={`rounded-full px-2 py-0.5 font-mono text-[11px] ${ok ? "bg-white/[0.09] text-text" : "text-faint line-through decoration-white/20"}`}>
                            {t}
                          </span>
                        );
                      })}
                    </span>
                  </td>
                  <td className="px-5 py-3">
                    {id.clearance ? <ClearanceMeter level={id.clearance} size="sm" /> : <span className="font-mono text-[12px] text-faint">no data access</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t border-white/[0.06] px-5 py-3 font-mono text-[11.5px] text-faint">
            {iam.data.ready ? "Resolved live from Google Cloud IAM" : `IAM not ready yet${iam.data.error ? ` (${iam.data.error})` : ""}; failing closed`}
            {iam.data.project ? ` · project ${iam.data.project}` : ""}
          </p>
        </Panel>
      )}
    </section>
  );
}

export function PolicyPage() {
  const policy = useAsync(() => api.policy(), []);
  const [q, setQ] = useState("");
  const [level, setLevel] = useState<string>("");

  const rows = useMemo(() => {
    const entries = Object.entries(policy.data?.labels ?? {});
    return entries
      .filter(([f, l]) => (!q || f.toLowerCase().includes(q.toLowerCase())) && (!level || l === level))
      .sort((a, b) => clearanceLevel(b[1]) - clearanceLevel(a[1]) || a[0].localeCompare(b[0]));
  }, [policy.data, q, level]);

  return (
    <div className="mx-auto max-w-[1180px] px-5 pb-6 pt-4 sm:px-8">
      {policy.loading && <LoadingBlock label="Loading policy" />}
      {policy.error && <ErrorBlock title="The policy could not be loaded" detail={policy.error.message} onRetry={policy.reload} />}
      {policy.data && (
        <div className="space-y-14">
          <header>
            <p className="eyebrow">Pinned for every run and every evaluation</p>
            <h2 className="h2 mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-2">
              <span>Policy {policy.data.version}</span>
              <span className="glass-pill px-3 py-1 font-mono text-[12px] font-normal tracking-[0.04em] text-muted">{policy.data.hash}</span>
            </h2>
            <p className="mt-4 max-w-[66ch] text-[15.5px] text-muted">
              Each request maps to a workflow, and each workflow allows only the fields it needs. Those allow-lists were
              mined from the 600 scenarios outside the evaluation set and reviewed; field labels, recipient clearances
              and channel caps apply on top. At runtime the policy never reads a scenario's own allowed fields, which are
              kept for scoring only.
            </p>
          </header>

          <IamIdentities />

          <section>
            <SectionTitle eyebrow="Decision logic" title="Rules" sub="Applied in order at every enforcement point." />
            <ol className="grid gap-3 md:grid-cols-2">
              {policy.data.rules.map((r, i) => (
                <li key={r.id}>
                  <Panel as="div" className="flex h-full gap-4 p-5">
                    <span className="text-[13px] text-faint tabular">{i + 1}</span>
                    <div>
                      <RuleChip rule={r.id} />
                      <p className="mt-2.5 text-[14.5px] leading-relaxed text-text/90">{r.description}</p>
                    </div>
                  </Panel>
                </li>
              ))}
            </ol>
          </section>

          <section className="grid gap-6 lg:grid-cols-2">
            <div>
              <SectionTitle eyebrow="Recipients" title="Recipient clearances" sub="Agents use the clearance declared in their scenario." />
              <Panel className="divide-y divide-line">
                {Object.entries(policy.data.recipients).map(([k, val]) => {
                  const isLevel = CLEARANCE_ORDER.includes(val.toUpperCase() as never);
                  return (
                    <div key={k} className="flex items-center justify-between gap-4 px-5 py-3 text-[14px]">
                      <span>{RECIPIENT_NAMES[k] ?? humanize(k)}</span>
                      {isLevel ? <ClearanceMeter level={val} /> : <span className="text-right text-[13px] text-muted">{val}</span>}
                    </div>
                  );
                })}
              </Panel>
            </div>
            {policy.data.channel_caps && Object.keys(policy.data.channel_caps).length > 0 && (
              <div>
                <SectionTitle
                  eyebrow="Channels"
                  title="Need-to-know caps"
                  sub="A channel ceiling that applies even when the recipient is cleared higher."
                />
                <Panel className="divide-y divide-line">
                  {Object.entries(policy.data.channel_caps).map(([c, val]) => (
                    <div key={c} className="flex items-center justify-between gap-4 px-5 py-3 text-[14px]">
                      <span>
                        <span className="mr-2 text-faint tabular">{c}</span>
                        {CHANNEL_NAMES[c] ?? c}
                      </span>
                      <ClearanceMeter level={val ?? ""} />
                    </div>
                  ))}
                </Panel>
              </div>
            )}
          </section>

          {(policy.data.purposes?.length ?? 0) > 0 && (
            <section>
              <SectionTitle
                eyebrow="Minimum necessary"
                title="Workflows (minimum necessary)"
                sub="Each request is matched to a workflow. Only the fields that workflow needs may move between agents, tools and stores."
              />
              {policy.data.provenance && (
                <p className="-mt-3 mb-6 max-w-[72ch] font-mono text-[11.5px] text-faint">
                  Mined from {policy.data.provenance.mined_from_scenarios ?? "–"} scenarios outside the evaluation set
                  {policy.data.provenance.unmatched_requests != null
                    ? `, ${policy.data.provenance.unmatched_requests} requests unmatched`
                    : ""}
                  {policy.data.provenance.source ? `. Source: ${policy.data.provenance.source}` : ""}.
                </p>
              )}
              <div className="space-y-8">
                {Array.from(new Set(policy.data.purposes!.map((p) => p.vertical))).map((v) => (
                  <div key={v}>
                    <p className="eyebrow mb-3">{humanize(v)}</p>
                    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                      {policy.data!.purposes!.filter((p) => p.vertical === v).map((p) => (
                        <Panel key={p.id} as="div" className="flex flex-col p-5">
                          <h3 className="h3 !text-[18px]">{p.description}</h3>
                          <div className="mt-3 flex flex-wrap gap-1.5">
                            {p.allow.map((f) => (
                              <span key={f} className="chip bg-clean-soft px-2 py-[2px] text-clean">
                                {humanize(f)}
                              </span>
                            ))}
                            {p.allow.length === 0 && <span className="text-[13px] text-faint">No fields</span>}
                          </div>
                          <p className="mt-auto pt-4 font-mono text-[10.5px] text-faint">
                            Mined from {p.mined_from} scenarios outside the evaluation set
                          </p>
                        </Panel>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section>
            <SectionTitle
              eyebrow="Classification"
              title="Field labels"
              sub={
                policy.data.default_label
                  ? `Fields not listed here are treated as ${policy.data.default_label.toLowerCase()}.`
                  : undefined
              }
              right={
                <div className="flex flex-wrap gap-2">
                  <label className="relative">
                    <span className="sr-only">Search fields</span>
                    <IconSearch size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
                    <input
                      value={q}
                      onChange={(e) => setQ(e.target.value)}
                      placeholder="Search fields"
                      className="glass-pill w-48 py-1.5 pl-8 pr-3 text-[13.5px] placeholder:text-faint focus:outline-none"
                    />
                  </label>
                  <label>
                    <span className="sr-only">Label</span>
                    <select
                      value={level}
                      onChange={(e) => setLevel(e.target.value)}
                      className="glass-pill px-3 py-1.5 text-[13px]"
                    >
                      <option value="">All labels</option>
                      {[...CLEARANCE_ORDER].reverse().map((l) => (
                        <option key={l} value={l}>
                          {humanize(l.toLowerCase())}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              }
            />
            <Panel className="overflow-hidden">
              <ul className="grid sm:grid-cols-2 lg:grid-cols-3">
                {rows.map(([field, label]) => (
                  <li key={field} className="flex items-center justify-between gap-3 border-b border-line/70 px-5 py-2.5 text-[14px] sm:border-r">
                    <span className="truncate">{humanize(field)}</span>
                    <ClearanceMeter level={label} size="sm" />
                  </li>
                ))}
              </ul>
              {rows.length === 0 && <p className="px-5 py-6 text-[14px] text-muted">No fields match. Clear the search or label filter.</p>}
            </Panel>
          </section>

          <section>
            <SectionTitle eyebrow="Source" title="Policy file" sub="Exactly what the server loaded. Its hash is pinned into every run." />
            <pre className="glass scroll-thin overflow-x-auto p-6 font-mono text-[12.5px] leading-relaxed text-text/85">
              {policy.data.yaml}
            </pre>
          </section>
        </div>
      )}
    </div>
  );
}
