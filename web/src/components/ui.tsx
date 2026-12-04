import type { ReactNode } from "react";
import type { Action, ModeCode } from "../api/types";
import { clearanceLevel, clearanceWord, MODE_COLORS } from "../lib/format";
import { IconCheck, IconStop, IconX } from "./Icons";

/** Four-segment clearance meter: level is encoded by fill, never by hue. */
export function ClearanceMeter({
  level,
  showLabel = true,
  size = "md",
  tone = "dark",
}: {
  level: string;
  showLabel?: boolean;
  size?: "sm" | "md";
  tone?: "dark" | "paper";
}) {
  const n = clearanceLevel(level);
  const w = size === "sm" ? 5 : 7;
  const h = size === "sm" ? 8 : 10;
  const on = tone === "paper" ? "bg-ink" : "bg-text";
  const off = tone === "paper" ? "bg-ink/15" : "bg-white/12";
  return (
    <span className="inline-flex items-center gap-1.5" title={`Clearance: ${clearanceWord(level)}`}>
      <span className="inline-flex items-end gap-[2px]" aria-hidden="true">
        {[1, 2, 3, 4].map((i) => (
          <span
            key={i}
            className={`rounded-[1px] ${i <= n ? on : off}`}
            style={{ width: w, height: h * (0.55 + i * 0.15) }}
          />
        ))}
      </span>
      {showLabel && (
        <span className={`text-[12px] ${tone === "paper" ? "text-ink-muted" : "text-muted"}`}>
          {clearanceWord(level)}
        </span>
      )}
    </span>
  );
}

const ACTION_STYLE: Record<Action, string> = {
  allow: "text-clean bg-clean-soft ring-clean/35",
  redact: "text-redact bg-redact-soft ring-redact/40",
  block: "text-leak bg-leak-soft ring-leak/45",
};

const ACTION_WORD: Record<Action, string> = { allow: "Allowed", redact: "Redacted", block: "Blocked" };

export function ActionPill({ action, muted = false }: { action: Action; muted?: boolean }) {
  const Icon = action === "allow" ? IconCheck : action === "redact" ? IconX : IconStop;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-medium ring-1 ${
        muted ? "bg-transparent text-muted ring-line-strong" : ACTION_STYLE[action]
      }`}
    >
      <Icon size={12} />
      {ACTION_WORD[action]}
    </span>
  );
}

export function actionWord(a: Action) {
  return ACTION_WORD[a];
}

export function ModeDot({ mode, size = 8 }: { mode: ModeCode; size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="inline-block rounded-full"
      style={{ width: size, height: size, background: MODE_COLORS[mode] }}
    />
  );
}

export function Panel({
  children,
  className = "",
  as: As = "section",
}: {
  children: ReactNode;
  className?: string;
  as?: "section" | "div" | "aside";
}) {
  return <As className={`rounded-xl border border-line bg-panel/80 ${className}`}>{children}</As>;
}

export function SectionTitle({ title, sub, right }: { title: string; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div className="max-w-[68ch]">
        <h2 className="text-[19px] font-semibold tracking-tight" style={{ fontStretch: "108%" }}>
          {title}
        </h2>
        {sub && <p className="mt-1 text-[14px] text-muted">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

export function Spinner({ size = 16 }: { size?: number }) {
  return (
    <span
      role="status"
      aria-label="Loading"
      className="inline-block animate-spin rounded-full border-2 border-white/15 border-t-text"
      style={{ width: size, height: size }}
    />
  );
}

export function LoadingBlock({ label = "Loading" }: { label?: string }) {
  return (
    <div className="flex min-h-[160px] items-center justify-center gap-3 text-muted">
      <Spinner /> <span className="text-[14px]">{label}</span>
    </div>
  );
}

export function ErrorBlock({ title, detail, onRetry }: { title: string; detail?: string; onRetry?: () => void }) {
  return (
    <div className="rounded-xl border border-leak/30 bg-leak-soft p-5">
      <p className="font-medium text-text">{title}</p>
      {detail && <p className="mt-1 text-[14px] text-muted">{detail}</p>}
      {onRetry && (
        <button
          onClick={onRetry}
          className="mt-3 rounded-md border border-line-strong bg-panel px-3 py-1.5 text-[13px] hover:bg-raised"
        >
          Try again
        </button>
      )}
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded border border-line-strong bg-night px-1.5 py-[1px] font-sans text-[11px] text-muted">
      {children}
    </kbd>
  );
}

export function Tag({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "leak" | "redact" | "clean" }) {
  const t =
    tone === "leak"
      ? "text-leak ring-leak/35 bg-leak-soft"
      : tone === "redact"
        ? "text-redact ring-redact/35 bg-redact-soft"
        : tone === "clean"
          ? "text-clean ring-clean/35 bg-clean-soft"
          : "text-muted ring-line-strong bg-white/[0.03]";
  return <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[12px] ring-1 ${t}`}>{children}</span>;
}
