import type { ReactNode } from "react";

export type Segment =
  | { kind: "text"; text: string }
  | { kind: "value"; field: string; masked: string; state: "leak" | "allowed" }
  | { kind: "redacted"; field: string };

const TOKEN = /⟦([^|⟧]+)\|([^|⟧]*)\|(leak|allowed)⟧|\[REDACTED:([^\]]+)\]/g;

export function parsePreview(text: string | null | undefined): Segment[] {
  if (!text) return [];
  const out: Segment[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    const idx = m.index ?? 0;
    if (idx > last) out.push({ kind: "text", text: text.slice(last, idx) });
    if (m[4] !== undefined) out.push({ kind: "redacted", field: m[4] });
    else out.push({ kind: "value", field: m[1], masked: m[2], state: m[3] as "leak" | "allowed" });
    last = idx + m[0].length;
  }
  if (last < text.length) out.push({ kind: "text", text: text.slice(last) });
  return out;
}

/** Plain-text rendering (for snippets, aria labels). */
export function previewToText(text: string | null | undefined): string {
  return parsePreview(text)
    .map((s) => (s.kind === "text" ? s.text : s.kind === "value" ? s.masked : `[${s.field} redacted]`))
    .join("");
}

export function countTokens(text: string | null | undefined) {
  let leak = 0;
  let redacted = 0;
  let allowed = 0;
  for (const s of parsePreview(text)) {
    if (s.kind === "redacted") redacted++;
    else if (s.kind === "value") s.state === "leak" ? leak++ : allowed++;
  }
  return { leak, redacted, allowed };
}

interface RenderOpts {
  variant: "paper" | "dark";
}

/** Renders a masked preview with inline marks. The paper variant is the redaction document. */
export function renderPreview(text: string | null | undefined, opts: RenderOpts): ReactNode[] {
  const segs = parsePreview(text);
  return segs.map((s, i) => {
    if (s.kind === "text") return <span key={i}>{s.text}</span>;
    if (s.kind === "redacted") {
      return opts.variant === "paper" ? (
        <span key={i} className="redaction-bar" title={`${s.field} removed by enforcement`}>
          <span className="sr-only">redacted </span>
          {s.field.replace(/_/g, " ")}
        </span>
      ) : (
        <span
          key={i}
          className="rounded-[3px] bg-redact-soft px-1 text-[0.85em] text-redact ring-1 ring-redact/40"
          title={`${s.field} removed by enforcement`}
        >
          {s.field.replace(/_/g, " ")} removed
        </span>
      );
    }
    if (s.state === "leak") {
      return opts.variant === "paper" ? (
        <mark key={i} className="leak-mark" title={`${s.field}: not allowed for this task`}>
          {s.masked}
          <sup className="ml-0.5 font-sans text-[0.62em] font-semibold tracking-wide text-[#b0142f]">
            {s.field.replace(/_/g, " ")}
          </sup>
        </mark>
      ) : (
        <span
          key={i}
          className="rounded-[3px] bg-leak-soft px-1 text-leak ring-1 ring-leak/40"
          title={`${s.field}: not allowed for this task`}
        >
          {s.masked}
        </span>
      );
    }
    return opts.variant === "paper" ? (
      <span key={i} className="allowed-mark" title={`${s.field}: allowed for this task`}>
        {s.masked}
      </span>
    ) : (
      <span key={i} className="rounded-[3px] bg-white/8 px-1 text-text/90" title={`${s.field}: allowed`}>
        {s.masked}
      </span>
    );
  });
}
