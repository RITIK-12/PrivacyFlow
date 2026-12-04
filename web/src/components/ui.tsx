import { useEffect, useRef, useState } from "react";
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
  const w = size === "sm" ? 4 : 6;
  const h = size === "sm" ? 8 : 10;
  const on = tone === "paper" ? "bg-ink" : "bg-text/90";
  const off = tone === "paper" ? "bg-ink/15" : "bg-white/12";
  return (
    <span className="inline-flex items-center gap-1.5" title={`Clearance: ${clearanceWord(level)}`}>
      <span className="inline-flex items-end gap-[2px]" aria-hidden="true">
        {[1, 2, 3, 4].map((i) => (
          <span key={i} className={`rounded-[1px] ${i <= n ? on : off}`} style={{ width: w, height: h * (0.55 + i * 0.15) }} />
        ))}
      </span>
      {showLabel && (
        <span className={`font-mono text-[11px] tracking-[0.04em] ${tone === "paper" ? "text-ink-muted" : "text-muted"}`}>
          {clearanceWord(level)}
        </span>
      )}
    </span>
  );
}

const ACTION_STYLE: Record<Action, string> = {
  allow: "text-clean bg-clean-soft",
  redact: "text-redact bg-redact-soft",
  block: "text-leak bg-leak-soft",
};

const ACTION_WORD: Record<Action, string> = { allow: "Allowed", redact: "Redacted", block: "Blocked" };

export function ActionPill({ action, muted = false }: { action: Action; muted?: boolean }) {
  const Icon = action === "allow" ? IconCheck : action === "redact" ? IconX : IconStop;
  return (
    <span
      className={`chip inline-flex items-center gap-1 px-2.5 py-[3px] shadow-[inset_0_1px_0_rgba(255,255,255,0.1),inset_0_0_0_1px_rgba(255,255,255,0.08)] ${
        muted ? "text-muted" : ACTION_STYLE[action]
      }`}
    >
      <Icon size={11} />
      {ACTION_WORD[action]}
    </span>
  );
}

export function actionWord(a: Action) {
  return ACTION_WORD[a];
}

export function ModeDot({ mode, size = 8 }: { mode: ModeCode; size?: number }) {
  return (
    <span aria-hidden="true" className="inline-block shrink-0 rounded-full" style={{ width: size, height: size, background: MODE_COLORS[mode] }} />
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
  return <As className={`glass ${className}`}>{children}</As>;
}

export function SectionTitle({
  eyebrow,
  title,
  sub,
  right,
}: {
  eyebrow?: string;
  title: string;
  sub?: ReactNode;
  right?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-[68ch]">
        {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
        <h2 className="h2">{title}</h2>
        {sub && <p className="mt-2 text-[15px] text-muted">{sub}</p>}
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
      <Spinner /> <span className="font-mono text-[12px] tracking-[0.04em]">{label}</span>
    </div>
  );
}

export function ErrorBlock({ title, detail, onRetry }: { title: string; detail?: string; onRetry?: () => void }) {
  return (
    <div className="glass p-6">
      <p className="eyebrow text-leak">Error</p>
      <p className="mt-2 font-medium text-text">{title}</p>
      {detail && <p className="mt-1 text-[14px] text-muted">{detail}</p>}
      {onRetry && (
        <button onClick={onRetry} className="btn-glass mt-4 px-4 py-1.5 text-[13px]">
          Try again
        </button>
      )}
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="glass-pill px-1.5 py-[1px] font-mono text-[10.5px] text-muted">{children}</kbd>;
}

export function Tag({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "leak" | "redact" | "clean" | "cap" }) {
  const t =
    tone === "leak"
      ? "text-leak bg-leak-soft"
      : tone === "redact"
        ? "text-redact bg-redact-soft"
        : tone === "clean"
          ? "text-clean bg-clean-soft"
          : tone === "cap"
            ? "text-cap bg-cap-soft"
            : "text-muted bg-[rgba(28,27,32,0.55)]";
  return (
    <span
      className={`chip inline-flex items-center gap-1 px-2.5 py-[3px] shadow-[inset_0_1px_0_rgba(255,255,255,0.1),inset_0_0_0_1px_rgba(255,255,255,0.08)] ${t}`}
    >
      {children}
    </span>
  );
}

/** Fades content up the first time it scrolls into view. */
export function Reveal({ children, className = "", delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.05 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className={`reveal ${visible ? "is-visible" : ""} ${className}`} style={{ transitionDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}
