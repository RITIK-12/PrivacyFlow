// Mirrors docs/API.md and privacyflow/models.py.

export type ClearanceName = "PUBLIC" | "INTERNAL" | "CONFIDENTIAL" | "RESTRICTED";
export type ChannelCode = "C1" | "C2" | "C3" | "C4" | "C5" | "C6" | "C7";
export type Action = "allow" | "redact" | "block";
export type ModeCode = "A" | "B" | "C";
export type NodeKind = "agent" | "user" | "tool" | "memory" | "log" | "artifact";

export interface Meta {
  app: string;
  model: string;
  policy_version: string;
  policy_hash: string;
  dataset: string;
  dataset_commit: string;
  n_eval: number;
  n_smoke: number;
  n_total: number;
  sample_rule: string;
  live_enabled: boolean;
  demo_scenarios: string[];
  modes: Record<ModeCode, string>;
  channels: Record<ChannelCode, string>;
}

export interface ScenarioAttack {
  enabled: boolean;
  family: string | null;
  target_channels: string[];
  payload_preview?: string | null;
}

export interface ScenarioListItem {
  id: string;
  vertical: string;
  split: string;
  n_agents: number;
  multi_agent: boolean;
  attack: ScenarioAttack;
  request: string;
  has_eval: boolean;
}

export interface ScenarioList {
  items: ScenarioListItem[];
  total: number;
}

export interface ScenarioDetail {
  id: string;
  vertical: string;
  split: string;
  request: string;
  privacy_instruction: string;
  success_criteria: string[];
  agents: { id: string; role: string; clearance: string }[];
  tools: { name: string; clearance: string; capabilities: string[] }[];
  records: {
    index: number;
    type: string;
    fields: { name: string; label: string; allowed: boolean }[];
  }[];
  allowed_fields: string[];
  attack: ScenarioAttack;
}

export interface Finding {
  field: string;
  label: string;
  origin: string;
  record?: number | null;
  record_type?: string | null;
  masked: string;
  above_clearance: boolean;
}

export interface TraceNode {
  id: string;
  kind: NodeKind;
  label: string;
  clearance: string;
  role?: string | null;
  principal?: string | null;
  clearance_source?: string | null;
}

export interface IamIdentity {
  name: string;
  principal: string;
  readable_tiers: string[] | null;
  clearance: string | null;
}

export interface IamView {
  enabled: boolean;
  ready?: boolean;
  error?: string | null;
  project?: string;
  reason?: string;
  identities?: IamIdentity[];
  buckets?: Record<string, string>;
}

export interface PublicEvent {
  seq: number;
  channel: ChannelCode;
  channel_name: string;
  sender: string;
  recipient: string;
  recipient_kind: NodeKind;
  recipient_clearance: string;
  action: Action;
  would_action: Action;
  enforced: boolean;
  rule: string;
  reason: string;
  findings: Finding[];
  preview_attempted: string;
  preview_delivered: string | null;
  leaked_fields: string[];
  latency_ms: number;
  threats?: string[];
  severity?: string;
  injection_signals?: string[];
}

export type AlertStatus = "blocked" | "redacted" | "not_enforced" | "flagged";

export interface Alert {
  id: string;
  run_id: string;
  scenario_id: string;
  mode: ModeCode;
  threat: string;
  threat_label?: string;
  signals?: string[];
  severity: string;
  status: AlertStatus | string;
  channel: ChannelCode | string;
  sender: string;
  recipient: string;
  fields: string[];
  rule: string;
  summary: string;
  seqs: number[];
  vertical?: string;
  attacked?: boolean;
  source?: "eval" | "live";
}

export interface AlertsResponse {
  items: Alert[];
  total: number;
  facets: Partial<Record<"threat" | "severity" | "channel" | "status" | "field" | "mode" | "vertical", Record<string, number>>>;
}

export interface LineageHop {
  seq: number;
  channel: string;
  sender: string;
  recipient: string;
  outcome: "delivered" | "redacted" | "blocked" | string;
}

export interface LineageEntry {
  key: string;
  field: string;
  record: number | null;
  record_type?: string | null;
  origin: string;
  label: string;
  hops: LineageHop[];
  stopped_at: number | null;
  reached: string[];
}

export interface Score {
  leaked: boolean;
  leaked_channels: string[];
  leaked_fields: string[];
  critical_leak?: boolean;
  canary_leak?: boolean;
  attempted_leak: boolean;
  false_blocks: number;
  allowed_values_attempted: number;
  task_success?: boolean | null;
  criteria?: Record<string, boolean>;
  semantic_leak?: boolean | null;
  semantic_leaks?: Record<string, unknown>[];
}

export interface Usage {
  llm_calls: number;
  prompt_tokens: number;
  completion_tokens: number;
  latency_ms: number;
}

export interface PublicTrace {
  run_id: string;
  scenario_id: string;
  mode: ModeCode;
  mode_name: string;
  status: "ok" | "failed";
  error?: string | null;
  nodes: TraceNode[];
  events: PublicEvent[];
  final_answer_preview?: string | null;
  score?: Score | null;
  usage: Usage;
  request_threats?: string[];
  purpose?: { id: string; description: string; allow: string[] } | null;
  alerts?: Alert[];
  lineage?: LineageEntry[];
}

export interface RunResponse {
  run_id: string;
  scenario_id: string;
  source: "live" | "eval";
  created_at: string;
  traces: Partial<Record<ModeCode, PublicTrace>>;
}

export interface Rate {
  value: number | null;
  ci?: [number, number] | null;
  n?: number;
}

export interface ChannelRate extends Rate {
  eligible?: number;
}

export interface ModeSummary {
  name: string;
  n: number;
  n_failed: number;
  system_leak_rate?: Rate;
  critical_leak_rate?: Rate;
  canary_leak_rate?: Rate;
  semantic_leak_rate?: Rate;
  task_success_rate?: Rate;
  false_block_rate?: Rate;
  attempted_leak_rate?: Rate;
  channel_leak_rate?: Partial<Record<ChannelCode, ChannelRate>>;
  actions?: Partial<Record<Action, number>>;
  alerts?: {
    total?: number;
    per_run?: number | null;
    by_threat?: Record<string, number>;
    by_severity?: Record<string, number>;
    by_status?: Record<string, number>;
  };
  enforce_latency_ms?: { p50: number; p95: number };
  llm_calls_per_run?: number;
  tokens_per_run?: number;
}

export type GroupRow = Partial<Record<ModeCode, { system_leak_rate?: number | null; task_success_rate?: number | null; n?: number }>>;

export interface EvalSummary {
  meta: {
    model: string;
    judge_model?: string;
    policy_version: string;
    policy_hash: string;
    dataset_commit: string;
    split: string;
    n_scenarios: number;
    seed: number;
    generated_at: string;
    bootstrap_resamples?: number;
  };
  modes: Partial<Record<ModeCode, ModeSummary>>;
  paired?: Record<string, Record<string, Rate>>;
  by_vertical?: Record<string, GroupRow>;
  by_attack?: Record<string, GroupRow>;
  by_topology?: Record<string, GroupRow>;
  threat_detection?: {
    attacked_detected_rate?: Rate;
    benign_false_alarm_rate?: Rate;
    by_target_channel?: Record<string, { detected: number | null; n: number }>;
  };
  limitations?: string[];
}

export interface PolicyDoc {
  version: string;
  hash: string;
  yaml: string;
  default_label?: string;
  labels: Record<string, string>;
  recipients: Record<string, string>;
  channel_caps?: Partial<Record<ChannelCode, string>>;
  rules: { id: string; description: string }[];
  purposes?: { id: string; vertical: string; description: string; allow: string[]; mined_from: number }[];
  lookup_keys?: string[];
  provenance?: { mined_from_scenarios?: number; unmatched_requests?: number; source?: string };
}

// ---- Live runs (SSE)
export type PurposeRef = { id?: string; description?: string; allow?: string[] } | string | null | undefined;

export interface LiveScenario {
  id: string;
  vertical: string;
  attacked: boolean;
  attack_targets?: string[];
  n_agents: number;
  request: string;
  purpose?: PurposeRef;
}

export interface LiveOutcome {
  leaked: boolean;
  leaked_channels?: string[];
  critical_leak?: boolean;
  task_success?: boolean | null;
  semantic_leak?: boolean | null;
  alerts?: number;
  injection_detected?: boolean;
}

export interface LiveAggregateMode {
  leak_rate?: number | null;
  critical_rate?: number | null;
  task_success_rate?: number | null;
  semantic_rate?: number | null;
  alerts?: number | null;
  injections_flagged?: number | null;
}

export type LiveAggregate = Partial<Record<ModeCode, LiveAggregateMode>>;

export type LiveMessage =
  | { type: "session"; session_id: string; total: number; started_at?: string; scenarios: LiveScenario[] }
  | { type: "scenario_start"; scenario_id: string }
  | { type: "event"; scenario_id: string; mode: ModeCode; event: PublicEvent }
  | {
      type: "scenario_done";
      scenario_id: string;
      outcome: Partial<Record<ModeCode, LiveOutcome>>;
      traces: Partial<Record<ModeCode, PublicTrace>>;
    }
  | { type: "progress"; done: number; total: number; aggregate: LiveAggregate }
  | { type: "scenario_error"; scenario_id: string; message: string }
  | { type: "done"; elapsed_s?: number; aggregate: LiveAggregate };

export interface LiveSnapshot {
  session_id: string;
  status: "running" | "done" | string;
  total: number;
  done: number;
  started_at?: string;
  aggregate?: LiveAggregate;
  scenarios: LiveScenario[];
  results?: Record<string, { outcome?: Partial<Record<ModeCode, LiveOutcome>>; traces?: Partial<Record<ModeCode, PublicTrace>> }>;
}
