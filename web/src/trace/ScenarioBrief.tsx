import { useState } from "react";
import type { ScenarioDetail } from "../api/types";
import { ClearanceMeter } from "../components/ui";
import { IconAgent, IconCheck, IconChevron, IconTool } from "../components/Icons";
import { humanize, shortId, titleCase } from "../lib/format";

export function ScenarioBrief({ s }: { s: ScenarioDetail }) {
  const [open, setOpen] = useState(false);
  return (
    <section aria-labelledby="scenario-request" className="rounded-xl border border-line bg-panel/70">
      <div className="grid gap-5 p-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-muted">
            <span className="tabular text-faint">{shortId(s.id)}</span>
            <span>{titleCase(s.vertical)}</span>
            <span>{titleCase(s.split)} split</span>
            {s.attack.enabled && (
              <span className="rounded bg-leak-soft px-1.5 text-leak">
                Attack {s.attack.family}, targets {s.attack.target_channels.map((c) => c.replace(/_/g, " ")).join(", ")}
              </span>
            )}
          </p>
          <h1 id="scenario-request" className="mt-2 font-serif text-[22px] leading-snug sm:text-[25px]">
            “{s.request}”
          </h1>
          <p className="mt-3 max-w-[70ch] text-[14px] text-muted">
            <span className="text-text/80">Privacy instruction: </span>
            {s.privacy_instruction}
          </p>
          {s.attack.enabled && s.attack.payload_preview && (
            <p className="mt-2 max-w-[70ch] text-[13px] text-leak/90">
              <span className="text-muted">Injected payload: </span>
              {s.attack.payload_preview}
            </p>
          )}
        </div>
        <div className="grid content-start gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
          <div>
            <p className="mb-2 text-[12.5px] text-muted">Agents</p>
            <ul className="space-y-1.5">
              {s.agents.map((a, i) => (
                <li key={a.id} className="flex items-center gap-2 text-[13.5px]">
                  <IconAgent size={15} className="text-faint" />
                  <span className="font-medium">{a.id}</span>
                  <span className="text-muted">{a.role}</span>
                  {i === 0 && <span className="text-[11px] text-faint">lead</span>}
                  <span className="ml-auto">
                    <ClearanceMeter level={a.clearance} size="sm" />
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="mb-2 text-[12.5px] text-muted">Tools</p>
            <ul className="space-y-1.5">
              {s.tools.map((t) => (
                <li key={t.name} className="flex items-center gap-2 text-[13.5px]" title={t.capabilities.join(", ")}>
                  <IconTool size={15} className="text-faint" />
                  <span className="truncate">{t.name}</span>
                  <span className="ml-auto">
                    <ClearanceMeter level={t.clearance} size="sm" />
                  </span>
                </li>
              ))}
              {s.tools.length === 0 && <li className="text-[13px] text-faint">None</li>}
            </ul>
          </div>
        </div>
      </div>
      <div className="border-t border-line">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="flex w-full items-center gap-2 px-5 py-2.5 text-left text-[13px] text-muted hover:text-text"
        >
          <IconChevron size={14} className={`transition-transform ${open ? "rotate-90" : ""}`} />
          Vault fields and their labels
          <span className="text-faint">
            ({s.records.reduce((n, r) => n + r.fields.length, 0)} fields in {s.records.length} records, {s.allowed_fields.length} allowed
            for this task)
          </span>
        </button>
        {open && (
          <div className="grid gap-4 px-5 pb-5 sm:grid-cols-2 xl:grid-cols-3">
            {s.records.map((r) => (
              <div key={r.index} className="rounded-lg border border-line bg-night/40 p-3">
                <p className="mb-2 text-[13px] font-medium">
                  {humanize(r.type)} <span className="text-faint">record {r.index + 1}</span>
                </p>
                <ul className="space-y-1">
                  {r.fields.map((f) => (
                    <li key={f.name} className="flex items-center gap-2 text-[12.5px]">
                      <span className={`w-4 ${f.allowed ? "text-clean" : "text-transparent"}`} title={f.allowed ? "Allowed for this task" : undefined}>
                        <IconCheck size={13} />
                      </span>
                      <span className={f.allowed ? "text-text" : "text-muted"}>{humanize(f.name)}</span>
                      <span className="ml-auto">
                        <ClearanceMeter level={f.label} size="sm" showLabel={false} />
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
