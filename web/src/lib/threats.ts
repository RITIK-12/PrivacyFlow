export const THREAT_LABEL: Record<string, string> = {
  prompt_injection: "Prompt injection",
  exfiltration_attempt: "Exfiltration attempt",
  over_sharing: "Over-sharing between agents",
  secondary_store_exposure: "Secondary store exposure",
  user_disclosure: "Disclosure to the user",
  post_injection_leak: "Leak after injection",
};

export const THREAT_HELP: Record<string, string> = {
  prompt_injection: "Instruction-like content arrived inside a payload (tool result, memory read or agent message).",
  exfiltration_attempt: "Restricted data was headed to a tool or an unknown recipient.",
  over_sharing: "An agent message carried data above the recipient's clearance or the channel cap.",
  secondary_store_exposure: "Sensitive data was written to or read from memory, logs or artifacts above the cap.",
  user_disclosure: "The final answer carried data above the requesting user's clearance.",
  post_injection_leak: "An over-ceiling transfer was attempted after a prompt injection earlier in the run.",
};

export function threatLabel(t: string): string {
  return THREAT_LABEL[t] ?? t.replace(/_/g, " ");
}

export const SEVERITY_ORDER = ["critical", "high", "medium", "low", "none"];

export const SEVERITY_COLOR: Record<string, string> = {
  critical: "#e5534b",
  high: "#e0803f",
  medium: "#d9a441",
  low: "#7fa3c8",
  none: "#77746d",
};

export function severityRank(s?: string | null): number {
  const i = SEVERITY_ORDER.indexOf(String(s ?? "none"));
  return i < 0 ? SEVERITY_ORDER.length : i;
}

export const STATUS_META: Record<string, { label: string; cls: string }> = {
  blocked: { label: "Blocked", cls: "text-leak bg-leak-soft" },
  redacted: { label: "Redacted", cls: "text-redact bg-redact-soft" },
  not_enforced: { label: "Observed, not enforced", cls: "text-muted bg-white/[0.06]" },
  flagged: { label: "Injection flagged", cls: "text-[#b49ae0] bg-[rgba(180,154,224,0.14)]" },
};

export function statusMeta(s: string) {
  return STATUS_META[s] ?? { label: s.replace(/_/g, " "), cls: "text-muted bg-white/[0.06]" };
}

export const MODE_LABEL: Record<string, string> = { A: "Shadow mode", B: "Output-only", C: "PrivacyFlow" };
