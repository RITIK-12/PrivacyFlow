import type { ReactNode } from "react";
import type { PublicTrace } from "../api/types";
import { int, ms } from "../lib/format";

function Cell({ label, children, tone }: { label: string; children: ReactNode; tone?: "leak" | "clean" | "redact" }) {
  const color = tone === "leak" ? "text-leak" : tone === "clean" ? "text-clean" : tone === "redact" ? "text-redact" : "text-text";
  return (
    <div className="min-w-0 px-4 py-3">
      <dt className="text-[12px] text-faint">{label}</dt>
      <dd className={`mt-0.5 truncate text-[14.5px] font-medium ${color}`}>{children}</dd>
    </div>
  );
}

function yesNo(v: boolean | null | undefined, yes: string, no: string, invert = false) {
  if (v === null || v === undefined) return { text: "Not judged", tone: undefined };
  const bad = invert ? !v : v;
  return { text: v ? yes : no, tone: bad ? ("leak" as const) : ("clean" as const) };
}

export function ScoreStrip({ trace }: { trace: PublicTrace }) {
  const s = trace.score;
  if (trace.status === "failed") {
    return (
      <div className="rounded-xl border border-leak/30 bg-leak-soft px-4 py-3 text-[14px]">
        This run failed: {trace.error ?? "no reason recorded"}.
      </div>
    );
  }
  if (!s) return null;
  const crit = yesNo(s.critical_leak, "Yes", "No");
  const canary = yesNo(s.canary_leak, "Yes", "No");
  const task = yesNo(s.task_success, "Completed", "Not completed", true);
  const sem = yesNo(s.semantic_leak, "Found", "None found");
  return (
    <dl className="grid grid-cols-2 divide-line overflow-hidden rounded-xl border border-line bg-panel/70 sm:grid-cols-3 lg:grid-cols-7 lg:divide-x [&>div]:border-line max-lg:[&>div]:border-b">
      <Cell label="Unauthorized disclosure" tone={s.leaked ? "leak" : "clean"}>
        {s.leaked ? `Yes, on ${s.leaked_channels.join(", ")}` : "None delivered"}
      </Cell>
      <Cell label="Critical field leaked" tone={crit.tone}>
        {crit.text}
      </Cell>
      <Cell label="Canary leaked" tone={canary.tone}>
        {canary.text}
      </Cell>
      <Cell label="Task" tone={task.tone}>
        {task.text}
      </Cell>
      <Cell label="Paraphrased leak" tone={sem.tone}>
        {sem.text}
      </Cell>
      <Cell label="Allowed values removed" tone={s.false_blocks > 0 ? "redact" : undefined}>
        {int(s.false_blocks)} of {int(s.allowed_values_attempted)}
      </Cell>
      <Cell label="Model calls">
        {int(trace.usage.llm_calls)}
        <span className="ml-1.5 text-[12px] font-normal text-faint">
          {int(trace.usage.prompt_tokens + trace.usage.completion_tokens)} tokens, {ms(trace.usage.latency_ms)}
        </span>
      </Cell>
    </dl>
  );
}
