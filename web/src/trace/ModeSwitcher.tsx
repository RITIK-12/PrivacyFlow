import type { ModeCode, PublicTrace } from "../api/types";
import { Kbd } from "../components/ui";
import { MODE_COLORS } from "../lib/format";

const NAMES: Record<ModeCode, string> = { A: "Unprotected", B: "Output-only", C: "PrivacyFlow" };

export function ModeSwitcher({
  mode,
  onChange,
  traces,
}: {
  mode: ModeCode;
  onChange: (m: ModeCode) => void;
  traces: Partial<Record<ModeCode, PublicTrace>>;
}) {
  const modes: ModeCode[] = ["A", "B", "C"];
  return (
    <div className="flex w-full flex-wrap items-center gap-3 sm:w-auto">
      <div role="radiogroup" aria-label="Configuration" className="grid w-full grid-cols-3 rounded-xl bg-night p-1 ring-1 ring-line sm:inline-flex sm:w-auto">
        {modes.map((m, i) => {
          const t = traces[m];
          const active = m === mode;
          const leaked = t?.score?.leaked;
          return (
            <button
              key={m}
              role="radio"
              aria-checked={active}
              disabled={!t}
              onClick={() => onChange(m)}
              className={`relative flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-2 text-[12.5px] transition-colors disabled:cursor-not-allowed disabled:opacity-40 sm:gap-2 sm:px-4 sm:text-[13.5px] ${
                active ? "bg-raised text-text shadow-[inset_0_0_0_1px_var(--color-line-strong)]" : "text-muted hover:text-text"
              }`}
            >
              <span className="h-2 w-2 rounded-full" style={{ background: MODE_COLORS[m] }} aria-hidden="true" />
              <span className="font-medium">{NAMES[m]}</span>
              {t?.score && (
                <span
                  className={`hidden rounded px-1.5 text-[11px] sm:inline ${leaked ? "bg-leak-soft text-leak" : "bg-clean-soft text-clean"}`}
                >
                  {leaked ? "leaked" : "clean"}
                </span>
              )}
              <span className="sr-only">(shortcut {i + 1})</span>
            </button>
          );
        })}
      </div>
      <span className="hidden items-center gap-1 text-[12px] text-faint lg:inline-flex">
        <Kbd>1</Kbd>
        <Kbd>2</Kbd>
        <Kbd>3</Kbd> to switch
      </span>
    </div>
  );
}
