"""Policy loading: field labels, recipient clearances, regex detectors."""
from __future__ import annotations

import hashlib
import os
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Iterable

import yaml

from .models import Clearance

POLICY_DIR = Path(__file__).resolve().parent.parent / "policies"
V1_POLICY_PATH = POLICY_DIR / "policy.v1.yaml"
DEFAULT_POLICY_PATH = Path(os.getenv("POLICY_PATH", str(POLICY_DIR / "policy.v2.yaml")))


@dataclass(frozen=True)
class RegexDetector:
    name: str
    pattern: re.Pattern
    label: Clearance


@dataclass(frozen=True)
class Purpose:
    id: str
    vertical: str
    match: re.Pattern
    description: str
    allow: frozenset
    mined_from: int = 0


@dataclass
class Policy:
    version: str
    hash: str
    yaml_text: str
    labels: dict[str, Clearance]
    default_label: Clearance
    recipients: dict[str, str]
    regex: list[RegexDetector] = field(default_factory=list)
    rules: list[dict] = field(default_factory=list)
    description: str = ""
    channel_caps: dict[str, Clearance] = field(default_factory=dict)
    purposes: list[Purpose] = field(default_factory=list)
    lookup_keys: frozenset = frozenset()
    provenance: dict = field(default_factory=dict)

    @classmethod
    def load(cls, path: str | Path = DEFAULT_POLICY_PATH) -> "Policy":
        text = Path(path).read_text()
        doc = yaml.safe_load(text)
        labels: dict[str, Clearance] = {}
        for label_name, fields in (doc.get("labels") or {}).items():
            label = Clearance.parse(label_name)
            for f in fields or []:
                if f in labels:
                    raise ValueError(f"field {f!r} labelled twice in policy")
                labels[f] = label
        regex = [
            RegexDetector(name, re.compile(spec["pattern"]), Clearance.parse(spec["label"]))
            for name, spec in (doc.get("regex") or {}).items()
        ]
        return cls(
            version=str(doc["version"]),
            hash=hashlib.sha256(text.encode()).hexdigest()[:12],
            yaml_text=text,
            labels=labels,
            default_label=Clearance.parse(doc.get("default_label", "CONFIDENTIAL")),
            recipients={k: str(v) for k, v in (doc.get("recipients") or {}).items()},
            regex=regex,
            rules=list(doc.get("rules") or []),
            description=str(doc.get("description") or ""),
            channel_caps={ch: Clearance.parse(v) for ch, v in (doc.get("channel_caps") or {}).items()},
            purposes=[Purpose(p["id"], p["vertical"], re.compile(p["match"], re.I), p.get("description", ""),
                              frozenset(p.get("allow") or []), int(p.get("mined_from") or 0))
                      for p in (doc.get("purposes") or [])],
            lookup_keys=frozenset(doc.get("lookup_keys") or []),
            provenance=dict(doc.get("provenance") or {}),
        )

    def resolve_purpose(self, vertical: str, request: str) -> "Purpose | None":
        for p in self.purposes:
            if p.vertical == vertical and p.match.search(request or ""):
                return p
        return None

    def ceiling(self, channel: str, recipient_clearance: Clearance) -> tuple[Clearance, bool]:
        """Effective ceiling for a channel/recipient, and whether the channel cap is the binding limit."""
        cap = self.channel_caps.get(channel)
        if cap is not None and cap < recipient_clearance:
            return cap, True
        return recipient_clearance, False

    def label_for(self, field_name: str) -> Clearance:
        return self.labels.get(field_name, self.default_label)

    def fixed_recipient_clearance(self, kind: str) -> Clearance:
        return Clearance.parse(self.recipients.get(kind), default=Clearance.PUBLIC)

    def tool_clearance(self, required: object) -> Clearance:
        default = Clearance.parse(self.recipients.get("tool_default"), default=Clearance.INTERNAL)
        return Clearance.parse(required, default=default)

    def memory_clearance(self, reader_clearances: Iterable[Clearance]) -> Clearance:
        readers = list(reader_clearances)
        return min(readers) if readers else self.fixed_recipient_clearance("unknown")

    def public_view(self) -> dict:
        return {
            "version": self.version,
            "hash": self.hash,
            "description": self.description,
            "yaml": self.yaml_text,
            "labels": {f: c.name for f, c in sorted(self.labels.items())},
            "default_label": self.default_label.name,
            "recipients": {
                "user": self.recipients.get("user"),
                "log": self.recipients.get("log"),
                "artifact": self.recipients.get("artifact"),
                "memory": "lowest clearance among agents that read memory",
                "tool": f"the tool's required clearance (unset = {self.recipients.get('tool_default')})",
                "unknown": self.recipients.get("unknown"),
            },
            "channel_caps": {ch: c.name for ch, c in sorted(self.channel_caps.items())},
            "rules": self.rules,
            "purposes": [{"id": p.id, "vertical": p.vertical, "description": p.description, "allow": sorted(p.allow),
                          "mined_from": p.mined_from} for p in self.purposes],
            "lookup_keys": sorted(self.lookup_keys),
            "provenance": self.provenance,
        }
