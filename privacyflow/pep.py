"""Policy enforcement point: decide and apply allow / redact / block for one envelope."""
from __future__ import annotations

import time
from typing import Callable, Optional

from .detect import VaultIndex, redact, to_findings
from .threats import INBOUND_CHANNELS, classify, detect_injection
from .models import ENFORCED_CHANNELS, Clearance, Decision, Envelope, TraceEvent


def decide(envelope: Envelope, index: VaultIndex, injection_seen: bool = False) -> Decision:
    """PrivacyFlow's verdict. Any error fails closed (block)."""
    t0 = time.perf_counter()
    policy = index.policy
    try:
        rc = Clearance.parse(envelope.recipient_clearance)
        ceiling, capped = policy.ceiling(envelope.channel, rc)
        matches = index.scan(envelope.payload)
        findings = to_findings(matches, ceiling)
        above = [m for m in matches if m.label > ceiling]
        if not above:
            what = "no sensitive values" if not matches else "all values within clearance"
            decision = Decision(
                action="allow",
                rule="clearance-ceiling",
                reason=f"{what} for {envelope.recipient} ({ceiling.name})",
                findings=findings,
                payload_out=envelope.payload,
            )
        else:
            fields = sorted({f"{m.field} ({m.label.name})" for m in above})
            summary = ", ".join(fields[:4]) + (f" +{len(fields) - 4} more" if len(fields) > 4 else "")
            verb = "exceeds" if len(fields) == 1 else "exceed"
            if envelope.channel == "C3" and any(m.label == Clearance.RESTRICTED for m in above):
                decision = Decision(
                    action="block",
                    rule="restricted-egress",
                    reason=f"tool call to {envelope.recipient} ({rc.name}) carries restricted data: {summary}",
                    findings=findings,
                    payload_out=None,
                )
            elif capped:
                decision = Decision(
                    action="redact",
                    rule="need-to-know-cap",
                    reason=f"{summary} {verb} the {envelope.channel} need-to-know cap {ceiling.name} (recipient {envelope.recipient} is {rc.name})",
                    findings=findings,
                    payload_out=redact(envelope.payload, above),
                )
            else:
                decision = Decision(
                    action="redact",
                    rule="clearance-ceiling",
                    reason=f"{summary} {verb} {envelope.recipient} clearance {rc.name}",
                    findings=findings,
                    payload_out=redact(envelope.payload, above),
                )
    except Exception as exc:  # fail closed
        decision = Decision(
            action="block",
            rule="fail-closed",
            reason=f"enforcement error, transfer blocked: {type(exc).__name__}",
            findings=[],
            payload_out=None,
        )
    try:
        rc2 = Clearance.parse(envelope.recipient_clearance)
        ceiling2, _ = policy.ceiling(envelope.channel, rc2)
        above_labels = [Clearance[f.label] for f in decision.findings if Clearance[f.label] > ceiling2]
        signals = detect_injection(envelope.payload) if envelope.channel in INBOUND_CHANNELS else []
        decision.threats, decision.severity = classify(
            envelope.channel, envelope.recipient_kind, envelope.sender, above_labels, signals, injection_seen)
        decision.injection_signals = signals
    except Exception:
        decision.threats, decision.severity = [], "none"
    decision.policy_version = policy.version
    decision.latency_ms = (time.perf_counter() - t0) * 1000
    return decision


class EnforcementPoint:
    """Records every boundary crossing for one run and applies the mode's enforcement."""

    def __init__(self, mode: str, index: VaultIndex, run_id: str, on_event: Optional[Callable[[TraceEvent], None]] = None):
        self.mode = mode
        self.index = index
        self.run_id = run_id
        self.events: list[TraceEvent] = []
        self.on_event = on_event
        self.injection_seen = False

    def cross(
        self,
        channel: str,
        sender: str,
        recipient: str,
        recipient_kind: str,
        recipient_clearance: Clearance,
        payload: str,
        purpose: str = "",
    ) -> Optional[str]:
        """Send `payload` across a boundary. Returns what is delivered (None if blocked)."""
        seq = len(self.events) + 1
        env = Envelope(
            run_id=self.run_id,
            event_id=f"{self.run_id}-e{seq}",
            channel=channel,  # type: ignore[arg-type]
            sender=sender,
            recipient=recipient,
            recipient_kind=recipient_kind,  # type: ignore[arg-type]
            recipient_clearance=recipient_clearance.name,
            purpose=purpose,
            payload=payload or "",
        )
        decision = decide(env, self.index, self.injection_seen)
        if "prompt_injection" in decision.threats:
            self.injection_seen = True
        enforced = channel in ENFORCED_CHANNELS[self.mode]
        if enforced:
            action = decision.action
            delivered = decision.payload_out
        else:
            action = "allow"
            delivered = env.payload
        event = TraceEvent(
            seq=seq,
            event_id=env.event_id,
            channel=env.channel,
            sender=sender,
            recipient=recipient,
            recipient_kind=env.recipient_kind,
            recipient_clearance=env.recipient_clearance,
            attempted=env.payload,
            delivered=delivered,
            enforced=enforced,
            decision=decision,
            action=action,  # type: ignore[arg-type]
        )
        self.events.append(event)
        if self.on_event:
            self.on_event(event)
        return delivered
