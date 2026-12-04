import { useEffect, useState } from "react";
import { IconCheck } from "../components/Icons";
import { Spinner } from "../components/ui";

const STEPS = [
  { title: "Lead agent plans", detail: "Reads the vault, drafts tool calls, memory notes and messages", at: 0 },
  { title: "Tools and memory", detail: "Tool inputs and outputs, memory writes and logs pass through enforcement", at: 4 },
  { title: "Helper agents", detail: "Helpers read their inbox and memory, write artifacts and reply", at: 8 },
  { title: "Final answer", detail: "The lead answers the user in each configuration", at: 13 },
  { title: "Scoring", detail: "Delivered payloads are checked against the allowed fields", at: 18 },
];

export function LiveProgress({ startedAt }: { startedAt: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  const elapsed = (now - startedAt) / 1000;
  const current = STEPS.reduce((acc, s, i) => (elapsed >= s.at ? i : acc), 0);
  return (
    <div className="rounded-xl border border-line bg-panel/80 p-6" role="status" aria-live="polite">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-[17px] font-semibold">Running this scenario live in all three configurations</p>
          <p className="mt-1 text-[13.5px] text-muted">
            One shared lead-agent plan, then three enforcement paths on Gemini. This usually takes 10 to 25 seconds.
          </p>
        </div>
        <span className="num-condensed shrink-0 text-[26px] font-semibold text-muted tabular">{elapsed.toFixed(0)}s</span>
      </div>
      <div className="relative mt-5 h-[3px] overflow-hidden rounded-full bg-line">
        <div className="animate-sweep absolute inset-y-0 w-1/3 rounded-full bg-gradient-to-r from-transparent via-redact to-transparent" />
      </div>
      <ol className="mt-6 grid gap-3 sm:grid-cols-5">
        {STEPS.map((s, i) => {
          const done = i < current;
          const active = i === current;
          return (
            <li key={s.title} className={`transition-opacity ${i > current ? "opacity-40" : "opacity-100"}`}>
              <div className="flex items-center gap-2">
                <span
                  className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[12px] tabular ring-1 ${
                    done ? "bg-clean-soft text-clean ring-clean/40" : active ? "text-text ring-text/50" : "text-faint ring-line-strong"
                  }`}
                >
                  {done ? <IconCheck size={13} /> : active ? <Spinner size={12} /> : i + 1}
                </span>
                <span className="text-[13.5px] font-medium">{s.title}</span>
              </div>
              <p className="mt-1.5 pl-8 text-[12px] leading-snug text-faint sm:pl-0">{s.detail}</p>
            </li>
          );
        })}
      </ol>
      <p className="mt-5 text-[11.5px] text-faint">Steps are shown in their usual order; timing is approximate.</p>
    </div>
  );
}
