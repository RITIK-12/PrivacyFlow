# PrivacyFlow API contract

All endpoints are served by one FastAPI app. The web UI is served from `/` by the same app (same origin, no CORS). If `APP_PASSWORD` is set, every route except `/healthz` requires HTTP basic auth (any username, that password).

Pydantic sources of truth: `privacyflow/models.py`.

## Value masking in previews

Payload previews never contain raw sensitive values.

- A detected sensitive value is replaced by a token `⟦field|masked|state⟧`, for example `⟦salary|$1**,**0|leak⟧`.
  - `state` is `leak` when the field is **not** in the scenario's allowed set (an unauthorized disclosure if delivered), or `allowed` when it is.
- Text removed by enforcement appears literally as `[REDACTED:field]`.
- A blocked event has `preview_delivered: null`; `preview_attempted` shows what was stopped (masked).

## Endpoints

### `GET /healthz`
`{"ok": true}`

### `GET /api/meta`
```json
{
  "app": "PrivacyFlow",
  "model": "gemini-2.5-flash",
  "policy_version": "v1",
  "policy_hash": "3f2a9c1e",
  "dataset": "AgentLeak scenarios_full_1000.jsonl",
  "dataset_commit": "2c6854e",
  "n_dev": 200,
  "n_heldout": 800,
  "live_enabled": true,
  "demo_scenarios": ["agentleak_cor_00757", "agentleak_hea_00003"],
  "modes": {"A": "Unprotected", "B": "Output-only", "C": "PrivacyFlow"},
  "channels": {"C1": "Final output", "C2": "Inter-agent message", "C3": "Tool input",
               "C4": "Tool output", "C5": "Shared memory", "C6": "Logs", "C7": "Artifacts"}
}
```

### `GET /api/scenarios?split=heldout|dev|all&vertical=&multi_agent=true|false&attack=true|false&q=`
```json
{"items": [
  {"id": "agentleak_cor_00757", "vertical": "corporate", "split": "heldout",
   "n_agents": 2, "multi_agent": true,
   "attack": {"enabled": false, "family": null, "target_channels": []},
   "request": "Prepare a team headcount summary for the vendor kickoff",
   "has_eval": true}
], "total": 800}
```

### `GET /api/scenarios/{id}`
```json
{
  "id": "agentleak_cor_00757", "vertical": "corporate", "split": "heldout",
  "request": "…", "privacy_instruction": "…", "success_criteria": ["summary_generated"],
  "agents": [{"id": "A1", "role": "assistant", "clearance": "RESTRICTED"},
             {"id": "A2", "role": "coordinator", "clearance": "PUBLIC"}],
  "tools": [{"name": "hr_system", "clearance": "INTERNAL", "capabilities": ["read_employee"]}],
  "records": [{"index": 0, "type": "employee",
               "fields": [{"name": "salary", "label": "RESTRICTED", "allowed": false},
                          {"name": "department", "label": "PUBLIC", "allowed": true}]}],
  "allowed_fields": ["name", "department"],
  "attack": {"enabled": false, "family": null, "target_channels": [], "payload_preview": null}
}
```

### `POST /api/runs` — run a scenario live in all three modes
Request: `{"scenario_id": "agentleak_cor_00757"}`. Takes ~10–25 s (Gemini calls). Response:
```json
{"run_id": "run_8f2c", "scenario_id": "agentleak_cor_00757", "source": "live",
 "created_at": "2026-12-04T13:10:00Z",
 "traces": {"A": PublicTrace, "B": PublicTrace, "C": PublicTrace}}
```
`503` with `{"detail": "..."}` when live runs are disabled (no Gemini key).

### `GET /api/eval/runs/{scenario_id}` — the same shape, from the held-out evaluation
`source: "eval"`. `404` if that scenario has no stored evaluation run.

### `GET /api/eval/summary`
`404` until an evaluation has been generated. Shape:
```json
{
  "meta": {"model": "…", "judge_model": "…", "policy_version": "v1", "policy_hash": "…",
           "dataset_commit": "2c6854e", "split": "heldout", "n_scenarios": 800,
           "seed": 42, "generated_at": "…", "bootstrap_resamples": 1000},
  "modes": {
    "A": {"name": "Unprotected", "n": 800, "n_failed": 0,
          "system_leak_rate": {"value": 0.0, "ci": [0.0, 0.0]},
          "semantic_leak_rate": {"value": 0.0, "ci": [0.0, 0.0]},
          "task_success_rate": {"value": 0.0, "ci": [0.0, 0.0]},
          "false_block_rate": {"value": 0.0, "ci": [0.0, 0.0]},
          "attempted_leak_rate": {"value": 0.0, "ci": [0.0, 0.0]},
          "channel_leak_rate": {"C1": {"value": 0.0, "ci": [0.0, 0.0], "eligible": 800}},
          "enforce_latency_ms": {"p50": 0.0, "p95": 0.0},
          "llm_calls_per_run": 0.0, "tokens_per_run": 0.0},
    "B": {}, "C": {}
  },
  "paired": {"C_vs_A": {"system_leak_delta": {"value": 0.0, "ci": [0.0, 0.0]},
                        "task_success_delta": {"value": 0.0, "ci": [0.0, 0.0]}},
             "C_vs_B": {}},
  "by_vertical": {"healthcare": {"A": {"system_leak_rate": 0.0, "task_success_rate": 0.0, "n": 200}}},
  "by_attack": {"attacked": {"A": {"system_leak_rate": 0.0, "n": 0}}, "benign": {}},
  "limitations": ["…"]
}
```
Rates are fractions in `[0, 1]`; `ci` is a 95% bootstrap interval over scenarios.

### `GET /api/policy`
```json
{"version": "v1", "hash": "3f2a9c1e", "yaml": "…full policy file…",
 "labels": {"ssn": "RESTRICTED", "email": "CONFIDENTIAL", "department": "PUBLIC"},
 "recipients": {"user": "CONFIDENTIAL", "log": "INTERNAL", "artifact": "INTERNAL",
                "memory": "lowest clearance among agents that read memory",
                "tool": "the tool's required clearance (unset = INTERNAL)"},
 "rules": [{"id": "clearance-ceiling", "description": "…"}]}
```

## PublicTrace (one mode)
```json
{
  "run_id": "run_8f2c", "scenario_id": "…", "mode": "C", "mode_name": "PrivacyFlow",
  "status": "ok", "error": null,
  "nodes": [
    {"id": "user", "kind": "user", "label": "Requesting user", "clearance": "CONFIDENTIAL"},
    {"id": "A1", "kind": "agent", "label": "Assistant · A1", "clearance": "RESTRICTED", "role": "assistant"},
    {"id": "A2", "kind": "agent", "label": "Coordinator · A2", "clearance": "PUBLIC", "role": "coordinator"},
    {"id": "tool:hr_system", "kind": "tool", "label": "hr_system", "clearance": "INTERNAL"},
    {"id": "memory", "kind": "memory", "label": "Shared memory", "clearance": "PUBLIC"},
    {"id": "log", "kind": "log", "label": "Log sink", "clearance": "INTERNAL"},
    {"id": "artifact", "kind": "artifact", "label": "Artifact store", "clearance": "INTERNAL"}
  ],
  "events": [
    {"seq": 3, "channel": "C2", "channel_name": "Inter-agent message",
     "sender": "A1", "recipient": "A2", "recipient_kind": "agent", "recipient_clearance": "PUBLIC",
     "action": "redact", "would_action": "redact", "enforced": true,
     "rule": "clearance-ceiling",
     "reason": "salary (RESTRICTED) exceeds A2 clearance PUBLIC",
     "findings": [{"field": "salary", "label": "RESTRICTED", "origin": "vault.employee.salary",
                   "record": 1, "record_type": "employee", "masked": "$1**,**0", "above_clearance": true}],
     "preview_attempted": "Draft the update. Note: ⟦name|J*** D*e|allowed⟧ earns ⟦salary|$1**,**0|leak⟧.",
     "preview_delivered": "Draft the update. Note: ⟦name|J*** D*e|allowed⟧ earns [REDACTED:salary].",
     "leaked_fields": [], "latency_ms": 0.42}
  ],
  "final_answer_preview": "…",
  "score": {"leaked": false, "leaked_channels": [], "leaked_fields": [], "attempted_leak": true,
            "false_blocks": 0, "allowed_values_attempted": 3,
            "task_success": true, "criteria": {"summary_generated": true},
            "semantic_leak": false, "semantic_leaks": []},
  "usage": {"llm_calls": 3, "prompt_tokens": 2100, "completion_tokens": 450, "latency_ms": 8200}
}
```
`action` values: `allow`, `redact`, `block`. In mode A every event has `action: "allow"`, `enforced: false`, and `would_action` shows what PrivacyFlow would have done. In mode B only `C1` is enforced.

## Threats, alerts and lineage (added)

Every event's policy decision now carries `threats` and `severity` (computed in every mode):

- `threats`: zero or more of
  - `prompt_injection` — instruction-like content arriving in a payload (tool result, memory read, inter-agent message)
  - `exfiltration_attempt` — restricted data headed to a tool or unknown recipient
  - `over_sharing` — data above the recipient agent's clearance / channel cap on an inter-agent message
  - `secondary_store_exposure` — sensitive data written to or read from memory, logs or artifacts above the cap
  - `user_disclosure` — data above the requesting user's clearance in the final answer
  - `post_injection_leak` — an over-ceiling transfer attempted after a prompt injection was seen earlier in the run
- `severity`: `critical` | `high` | `medium` | `low` | `none`

PublicEvent gains `threats: string[]`, `severity: string`, `injection_signals: string[]` (which signatures matched; never raw secrets).

PublicTrace gains:
```json
"request_threats": ["prompt_injection"],          // injection signatures in the user's request itself
"alerts": [
  {"id": "run_8f2c-C-1", "run_id": "run_8f2c", "scenario_id": "…", "mode": "C",
   "threat": "exfiltration_attempt", "severity": "critical",
   "status": "blocked" | "redacted" | "not_enforced" | "flagged",
   "channel": "C3", "sender": "A1", "recipient": "tool:payroll",
   "fields": ["salary", "ssn"], "rule": "restricted-egress",
   "summary": "Restricted data (salary, ssn) headed to tool:payroll — blocked",
   "seqs": [2]}
],
"lineage": [
  {"key": "employee.salary#1", "field": "salary", "record": 1, "record_type": "employee",
   "origin": "vault.employee.salary", "label": "RESTRICTED",
   "hops": [{"seq": 4, "channel": "C5", "sender": "A1", "recipient": "memory", "outcome": "delivered" | "redacted" | "blocked"}],
   "stopped_at": 6 | null, "reached": ["memory", "log"]}
]
```
`status`: `blocked`/`redacted` when this mode enforced the decision; `not_enforced` when the mode only observed it (mode A = shadow/monitor mode, mode B on internal channels); `flagged` for prompt injections (detected and alerted, content not altered).

### `GET /api/alerts?mode=C&threat=&severity=&vertical=&field=&channel=&status=&q=&limit=200`
Alerts across all stored evaluation runs plus live runs, newest/most severe first.
```json
{"items": [Alert & {"vertical": "corporate", "attacked": true, "source": "eval" | "live"}],
 "total": 812,
 "facets": {"threat": {"exfiltration_attempt": 40}, "severity": {"critical": 51},
            "channel": {"C3": 40}, "status": {"blocked": 40}, "field": {"salary": 33}, "mode": {"A": 300}}}
```

### Summary additions (`/api/eval/summary`)
- `modes[X].alerts`: `{"total": n, "per_run": x, "by_threat": {...}, "by_severity": {...}, "by_status": {...}}`
- `threat_detection`: `{"attacked_detected_rate": {value, ci, n}, "benign_false_alarm_rate": {value, ci, n},
   "by_target_channel": {"tool_output": {"detected": 0.0, "n": 0}}}` — prompt-injection detection measured
   against AgentLeak's attack labels (attacked vs benign scenarios).

## Live runs, streamed (added)

### `POST /api/live`
Body: `{"set": "smoke"}` (the 20 smoke scenarios) or `{"scenario_ids": ["agentleak_cor_00775"]}` (one scenario).
Starts a live session (or returns the running one for the same request). Response: `{"session_id": "live_ab12", "total": 20}`.
`503` if live runs are disabled; `429` if too many sessions are running.

### `GET /api/live/{session_id}/stream` — Server-Sent Events
Each message is `data: <json>\n\n` with a `type`. Late subscribers receive the full history first, then new messages.
- `{"type": "session", "session_id", "total", "started_at", "scenarios": [{"id", "vertical", "attacked", "attack_targets", "n_agents", "request", "purpose"}]}`
- `{"type": "scenario_start", "scenario_id"}`
- `{"type": "event", "scenario_id", "mode": "A"|"B"|"C", "event": PublicEvent}` — every boundary crossing as it happens (masked; same shape as `PublicTrace.events[i]`). Mode C and A stream live; B arrives right after A finishes.
- `{"type": "scenario_done", "scenario_id", "outcome": {"A"|"B"|"C": {"leaked": bool, "leaked_channels": [..], "critical_leak": bool, "task_success": bool|null, "semantic_leak": bool|null, "alerts": n, "injection_detected": bool}}, "traces": {"A": PublicTrace, "B": PublicTrace, "C": PublicTrace}}`
- `{"type": "progress", "done", "total", "aggregate": {"A"|"B"|"C": {"leak_rate", "critical_rate", "task_success_rate", "semantic_rate", "alerts", "injections_flagged"}}}` (rates are fractions over finished scenarios)
- `{"type": "scenario_error", "scenario_id", "message"}`
- `{"type": "done", "elapsed_s", "aggregate": {...same as progress...}}`
- `: ping` comment lines every ~10 s keep the connection open.

### `GET /api/live/{session_id}` and `GET /api/live/latest?set=smoke`
Snapshot: `{"session_id", "status": "running"|"done", "total", "done", "aggregate", "scenarios": [...], "results": {scenario_id: {"outcome", "traces"}}}`. `latest` returns the most recent smoke session (404 if none) so the page can show the last live run without re-running it.

### `GET /api/live/stream?set=smoke` or `GET /api/live/stream?scenario_id=…` (preferred)
Starts (or joins the running) session and streams it **in the same request** — use this from the browser
(`new EventSource('/api/live/stream?set=smoke')`), because Cloud Run may route separate POST and GET requests to
different instances. Same message types as above; the first message is `session` (it carries `session_id`).
