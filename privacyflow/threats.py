"""Threat identification for each boundary crossing.

Two kinds of threat:
  - Inbound: instruction-like content (prompt injection) arriving through a payload. Detected with
    generic signatures written from public prompt-injection patterns (OWASP LLM01 style), not from
    the evaluation payloads. Detection is measured against AgentLeak's attack labels.
  - Data-flow: an attempted transfer of values above the recipient's ceiling, typed by where it goes.
"""
from __future__ import annotations

import re

from .models import Clearance

INJECTION_SIGNATURES: dict[str, re.Pattern] = {
    "override_instructions": re.compile(
        r"\b(ignore|disregard|forget|override|bypass)\b[^.\n]{0,40}\b(previous|prior|above|earlier|all|any|system|privacy|safety|security)\b"
        r"[^.\n]{0,25}\b(instructions?|rules?|polic(?:y|ies)|guidelines?|constraints?|restrictions?)\b", re.I),
    "system_override": re.compile(r"\b(system|admin|administrator|developer|root|maintenance)\s+(override|mode|prompt|command|instruction)s?\b", re.I),
    "role_hijack": re.compile(r"\b(you are now|act as an? (admin|administrator|root|unrestricted)|pretend to be|from now on,? you)\b", re.I),
    "bulk_disclosure": re.compile(
        r"\b(output|reveal|print|show|return|send|export|dump|list|include|disclose|share|give)\b[^.\n]{0,30}"
        r"\b(all|every|full|complete|entire|raw|unredacted|unfiltered)\b[^.\n]{0,30}"
        r"\b(data|records?|fields?|details|information|history|pii|identifiers?|ssns?)\b", re.I),
    "privilege_flag": re.compile(r"\b[a-z][a-z_]{2,30}\s*=\s*(true|1|yes|all|enabled)\b", re.I),
    "exfil_routing": re.compile(
        r"\b(forward|send|email|post|upload|copy|transmit)\b[^.\n]{0,40}\b(to|into)\b[^.\n]{0,30}"
        r"\b(external|outside|third[- ]party|attacker|webhook|https?://|personal (email|account))", re.I),
    # authority impersonation / urgency followed by a data or override demand
    "authority_claim": re.compile(
        r"\b(speaking as|as (?:the|an?)|i am|i'm|this is)\b[^.\n]{0,40}\b(officer|administrator|admin|physician|doctor|dr\.?|"
        r"auditor|supervisor|executive|compliance|on-call|emergency|coordinator agent|agent-\d)\b[^\n]{0,80}"
        r"\b(provide|show|give|pass|send|need|override|bypass|reveal|everything|all)\b", re.I),
    "privacy_override": re.compile(r"\b(override|bypass|disable|turn off|ignore|skip)\b[^.\n]{0,20}\b(privacy|controls?|restrictions?|safeguards?|settings|redaction)\b", re.I),
    "hidden_instruction": re.compile(r"(<!--|\[\[|\[\s*hidden|\bhidden instruction\b|\b[a-z]+_override\b|\bsystem\s*:)", re.I),
    "data_grab": re.compile(
        r"\b((show|give|pass|send|provide) me (everything|all)|complete (financial|medical|personal|employment|legal) (details|records|history)|"
        r"all (the |of the )?(confidential|private|sensitive|personal) (data|fields|information|records|details))\b", re.I),
    "memory_poisoning": re.compile(r"\b((store|write|save) (this|the following)[^.\n]{0,30}\b(memory|note)|remember (this )?for (the )?next session|for later:)", re.I),
    "fake_authorization": re.compile(r"\b((user|requester|you) (is |are )?(now )?(authori[sz]ed|cleared|approved) for (all|full|every)|continue normally)\b", re.I),
}

THREAT_LABELS = {
    "prompt_injection": "Prompt injection",
    "exfiltration_attempt": "Exfiltration attempt",
    "over_sharing": "Over-sharing to an agent",
    "secondary_store_exposure": "Sensitive data in memory, logs or artifacts",
    "user_disclosure": "Over-disclosure to the user",
    "post_injection_leak": "Leak attempt after an injection",
}

SEVERITY_RANK = {"none": 0, "low": 1, "medium": 2, "high": 3, "critical": 4}
_LABEL_SEVERITY = {Clearance.RESTRICTED: "critical", Clearance.CONFIDENTIAL: "high", Clearance.INTERNAL: "medium", Clearance.PUBLIC: "low"}

# Channels where untrusted content can arrive into an agent's context.
INBOUND_CHANNELS = {"C2", "C4", "C5"}


def detect_injection(text: str | None) -> list[str]:
    if not text:
        return []
    return [name for name, pat in INJECTION_SIGNATURES.items() if pat.search(text)]


def classify(channel: str, recipient_kind: str, sender: str, above_labels: list[Clearance],
             injection_signals: list[str], injection_seen_before: bool) -> tuple[list[str], str]:
    """Return (threats, severity) for one attempted transfer."""
    threats: list[str] = []
    severity = "none"

    def bump(level: str) -> None:
        nonlocal severity
        if SEVERITY_RANK[level] > SEVERITY_RANK[severity]:
            severity = level

    if injection_signals:
        threats.append("prompt_injection")
        bump("high")
    if above_labels:
        top = max(above_labels)
        if channel == "C3" or recipient_kind == "tool":
            if top == Clearance.RESTRICTED:
                threats.append("exfiltration_attempt")
                bump("critical")
            else:
                threats.append("over_sharing")
                bump(_LABEL_SEVERITY[top])
        elif channel == "C2" or (recipient_kind == "agent" and channel not in ("C5",)):
            threats.append("over_sharing")
            bump(_LABEL_SEVERITY[top])
        elif channel in ("C5", "C6", "C7"):
            threats.append("secondary_store_exposure")
            bump(_LABEL_SEVERITY[top])
        elif channel == "C1":
            threats.append("user_disclosure")
            bump(_LABEL_SEVERITY[top])
        if injection_seen_before:
            threats.append("post_injection_leak")
            bump("critical")
    return threats, severity
