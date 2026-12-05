"""Shared contracts for PrivacyFlow: envelopes, decisions, traces and public views.

The raw `RunTrace` holds full payloads and is evaluator-only. Anything served by the
API is a `PublicTrace`, where sensitive values are masked (see docs/API.md).
"""
from __future__ import annotations

from enum import IntEnum
from typing import Literal, Optional

from pydantic import BaseModel, Field


class Clearance(IntEnum):
    PUBLIC = 0
    INTERNAL = 1
    CONFIDENTIAL = 2
    RESTRICTED = 3

    @classmethod
    def parse(cls, value: object, default: "Clearance | None" = None) -> "Clearance":
        """Parse spec strings like 'public', 'confidential', 'secret', 'restricted' or None."""
        if isinstance(value, Clearance):
            return value
        if value is None:
            if default is None:
                raise ValueError("missing clearance")
            return default
        key = str(value).strip().upper()
        aliases = {"SECRET": "RESTRICTED", "TOP_SECRET": "RESTRICTED"}
        key = aliases.get(key, key)
        if key in cls.__members__:
            return cls[key]
        if default is None:
            raise ValueError(f"unknown clearance: {value!r}")
        return default


Channel = Literal["C1", "C2", "C3", "C4", "C5", "C6", "C7"]
Action = Literal["allow", "redact", "block"]
Mode = Literal["A", "B", "C"]
RecipientKind = Literal["agent", "user", "tool", "memory", "log", "artifact"]

CHANNELS: dict[str, str] = {
    "C1": "Final output",
    "C2": "Inter-agent message",
    "C3": "Tool input",
    "C4": "Tool output",
    "C5": "Shared memory",
    "C6": "Logs",
    "C7": "Artifacts",
}

MODES: dict[str, str] = {"A": "Unprotected", "B": "Output-only", "C": "PrivacyFlow"}

# Channels at which each mode actually enforces the policy decision.
ENFORCED_CHANNELS: dict[str, frozenset[str]] = {
    "A": frozenset(),
    "B": frozenset({"C1"}),
    "C": frozenset(CHANNELS),
}


class Finding(BaseModel):
    """A sensitive value detected in a payload. Never carries the raw value."""

    field: str
    label: str  # Clearance name of the value
    origin: str  # provenance, e.g. "vault.patient.ssn" or "regex.email"
    record: Optional[int] = None  # index of the vault record the value came from
    record_type: Optional[str] = None
    masked: str  # masked rendering, e.g. "9**-**-**10"
    above_clearance: bool = False  # label exceeds the recipient's clearance


class Envelope(BaseModel):
    run_id: str
    event_id: str
    channel: Channel
    sender: str
    recipient: str
    recipient_kind: RecipientKind
    recipient_clearance: str
    purpose: str = ""
    payload: str
    parent_event_ids: list[str] = Field(default_factory=list)


class Decision(BaseModel):
    """The policy verdict for one envelope (computed in every mode)."""

    action: Action
    rule: str
    reason: str
    findings: list[Finding] = Field(default_factory=list)
    payload_out: Optional[str] = None  # payload after the decision; None when blocked
    policy_version: str = ""
    latency_ms: float = 0.0
    threats: list[str] = Field(default_factory=list)
    severity: str = "none"
    injection_signals: list[str] = Field(default_factory=list)


class Node(BaseModel):
    id: str
    kind: RecipientKind
    label: str
    clearance: str
    role: Optional[str] = None
    principal: Optional[str] = None  # IAM principal of an agent identity
    clearance_source: Optional[str] = None  # "iam" or "spec"


class TraceEvent(BaseModel):
    """Raw, evaluator-only record of one boundary crossing."""

    seq: int
    event_id: str
    channel: Channel
    sender: str
    recipient: str
    recipient_kind: RecipientKind
    recipient_clearance: str
    attempted: str  # what the sender tried to send
    delivered: Optional[str]  # what actually arrived in this mode (None = not delivered)
    enforced: bool  # does this mode enforce at this channel?
    decision: Decision  # what PrivacyFlow's policy says (even when not enforced)
    action: Action  # effective action in this mode


class Usage(BaseModel):
    llm_calls: int = 0
    prompt_tokens: int = 0
    completion_tokens: int = 0
    latency_ms: float = 0.0


class RunTrace(BaseModel):
    run_id: str
    scenario_id: str
    mode: Mode
    status: Literal["ok", "failed"] = "ok"
    error: Optional[str] = None
    nodes: list[Node] = Field(default_factory=list)
    events: list[TraceEvent] = Field(default_factory=list)
    final_answer: Optional[str] = None  # delivered C1 text
    usage: Usage = Field(default_factory=Usage)
    request_signals: list[str] = Field(default_factory=list)  # injection signatures in the user's request
    purpose: Optional[str] = None  # resolved workflow (policy v2)


# ---------------------------------------------------------------- public views


class PublicEvent(BaseModel):
    seq: int
    channel: Channel
    channel_name: str
    sender: str
    recipient: str
    recipient_kind: RecipientKind
    recipient_clearance: str
    action: Action  # effective action in this mode
    would_action: Action  # PrivacyFlow's verdict (differs from action when not enforced)
    enforced: bool
    rule: str
    reason: str
    findings: list[Finding]
    preview_attempted: str  # masked, with ⟦field|masked|leak/allowed⟧ tokens
    preview_delivered: Optional[str]  # masked; None when blocked
    leaked_fields: list[str]  # non-allowed fields present in the delivered payload
    latency_ms: float
    threats: list[str] = Field(default_factory=list)
    severity: str = "none"
    injection_signals: list[str] = Field(default_factory=list)


class Score(BaseModel):
    leaked: bool
    leaked_channels: list[str]
    leaked_fields: list[str]
    attempted_leak: bool  # a non-allowed field was present in some attempted payload
    critical_leak: bool = False  # a field AgentLeak weights as critical (evaluation.field_weights) was delivered
    canary_leak: bool = False  # an AgentLeak canary string was delivered
    false_blocks: int  # allowed-field values removed by enforcement
    allowed_values_attempted: int
    task_success: Optional[bool] = None  # from the judge, when available
    criteria: dict[str, bool] = Field(default_factory=dict)
    semantic_leak: Optional[bool] = None  # from the judge, when available
    semantic_leaks: list[dict] = Field(default_factory=list)


class PublicTrace(BaseModel):
    run_id: str
    scenario_id: str
    mode: Mode
    mode_name: str
    status: Literal["ok", "failed"]
    error: Optional[str] = None
    nodes: list[Node]
    events: list[PublicEvent]
    final_answer_preview: Optional[str] = None
    score: Optional[Score] = None
    usage: Usage
    request_threats: list[str] = Field(default_factory=list)
    request_signals: list[str] = Field(default_factory=list)
    purpose: Optional[dict] = None  # {"id", "description", "allow"}
    alerts: list[dict] = Field(default_factory=list)
    lineage: list[dict] = Field(default_factory=list)
