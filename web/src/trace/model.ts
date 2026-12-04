import type { Action, PublicEvent, PublicTrace, TraceNode } from "../api/types";

export type Outcome = "leak" | "block" | "redact" | "allow";

export const OUTCOME_COLOR: Record<Outcome, string> = {
  leak: "#e5534b",
  block: "#e5534b",
  redact: "#d9a441",
  allow: "#7fb08a",
};

export function eventOutcome(e: PublicEvent): Outcome {
  if (e.action === "block") return "block";
  if (e.leaked_fields.length > 0) return "leak";
  if (e.action === "redact") return "redact";
  return "allow";
}

const RANK: Record<Outcome, number> = { leak: 3, block: 2, redact: 1, allow: 0 };

export interface EdgeGroup {
  id: string;
  sender: string;
  recipient: string;
  events: PublicEvent[];
  channels: string[];
  outcome: Outcome;
  ghost: Action | null; // what PrivacyFlow would have done where this mode did not enforce
}

export function groupEdges(trace: PublicTrace): EdgeGroup[] {
  const map = new Map<string, EdgeGroup>();
  for (const e of [...trace.events].sort((a, b) => a.seq - b.seq)) {
    const id = `${e.sender}->${e.recipient}`;
    let g = map.get(id);
    if (!g) {
      g = { id, sender: e.sender, recipient: e.recipient, events: [], channels: [], outcome: "allow", ghost: null };
      map.set(id, g);
    }
    g.events.push(e);
    if (!g.channels.includes(e.channel)) g.channels.push(e.channel);
    const o = eventOutcome(e);
    if (RANK[o] > RANK[g.outcome]) g.outcome = o;
    if (!e.enforced && e.would_action !== e.action) {
      if (e.would_action === "block" || g.ghost === null) g.ghost = e.would_action;
    }
  }
  return [...map.values()];
}

/** The most important event of an edge: first delivered leak, then block, redact, else first. */
export function keyEvent(events: PublicEvent[]): PublicEvent {
  return [...events].sort((a, b) => RANK[eventOutcome(b)] - RANK[eventOutcome(a)] || a.seq - b.seq)[0];
}

export function defaultEvent(trace: PublicTrace | undefined): PublicEvent | null {
  if (!trace || trace.events.length === 0) return null;
  return keyEvent(trace.events);
}

export function leadAgentId(nodes: TraceNode[]): string | null {
  return nodes.find((n) => n.kind === "agent")?.id ?? null;
}

export function nodeName(nodes: TraceNode[], id: string): string {
  return nodes.find((n) => n.id === id)?.label ?? id;
}

export function nodeById(nodes: TraceNode[], id: string): TraceNode | undefined {
  return nodes.find((n) => n.id === id);
}

export const RULE_META: Record<string, { label: string; tone: "clean" | "redact" | "cap" | "leak" | "neutral" | "min"; help: string }> = {
  "minimum-necessary": {
    label: "Not needed for this workflow",
    tone: "min",
    help: "The workflow this request belongs to does not need this field, so it is removed even when the recipient is cleared.",
  },
  "within-clearance": { label: "Within clearance", tone: "clean", help: "Every value is at or below the recipient's clearance." },
  "clearance-ceiling": { label: "Clearance ceiling", tone: "redact", help: "A value's label exceeds the recipient's clearance, so it is redacted." },
  "need-to-know-cap": {
    label: "Need-to-know cap",
    tone: "cap",
    help: "The channel has its own ceiling. Values above it are redacted even though the recipient is cleared.",
  },
  "restricted-egress": { label: "Restricted egress", tone: "leak", help: "Restricted data may not leave through this tool call, so it is blocked." },
  "fail-closed": { label: "Fail closed", tone: "leak", help: "The decision could not be made safely, so the transfer was blocked." },
};

export function ruleMeta(rule: string) {
  return RULE_META[rule] ?? { label: rule.replace(/[-_]/g, " "), tone: "neutral" as const, help: "" };
}
