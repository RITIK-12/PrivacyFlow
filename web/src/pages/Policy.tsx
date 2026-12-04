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
    <div className="mx-auto max-w-[1240px] px-4 pb-24 pt-10 sm:px-6 sm:pt-14">
      {policy.loading && <LoadingBlock label="Loading policy" />}
      {policy.error && <ErrorBlock title="The policy could not be loaded" detail={policy.error.message} onRetry={policy.reload} />}
      {policy.data && (
        <div className="space-y-14">
          <header>
            <p className="text-[14px] text-muted">Pinned policy for every run and every evaluation</p>
            <h1 className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-2 text-[34px] font-medium tracking-tight sm:text-[42px]">
              <span>Policy {policy.data.version}</span>
              <span className="font-mono text-[15px] font-normal text-faint">{policy.data.hash}</span>
            </h1>
            <p className="mt-4 max-w-[66ch] text-[15.5px] text-muted">
              Labels come from one fixed field map applied to every scenario. Recipients get a clearance; a value whose
              label is above it never arrives. The policy never reads a scenario's allowed fields, which are kept for
              scoring only.
            </p>
          </header>

          <section>
            <SectionTitle title="Rules" sub="Applied in order at every enforcement point." />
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
              <SectionTitle title="Recipient clearances" sub="Agents use the clearance declared in their scenario." />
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

          <section>
            <SectionTitle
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
                      className="w-48 rounded-md border border-line bg-night py-1.5 pl-8 pr-2.5 text-[13.5px] placeholder:text-faint focus:border-line-strong focus:outline-none"
                    />
                  </label>
                  <label>
                    <span className="sr-only">Label</span>
                    <select
                      value={level}
                      onChange={(e) => setLevel(e.target.value)}
                      className="rounded-md border border-line bg-night px-2.5 py-1.5 text-[13px]"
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
            <SectionTitle title="Policy file" sub="Exactly what the server loaded. Its hash is pinned into every run." />
            <pre className="scroll-thin overflow-x-auto rounded-xl border border-line bg-night/80 p-5 font-mono text-[12.5px] leading-relaxed text-text/85">
              {policy.data.yaml}
            </pre>
          </section>
        </div>
      )}
    </div>
  );
}
