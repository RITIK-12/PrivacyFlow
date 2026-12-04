"""Detection: fingerprint every vault value of a scenario, plus regex detectors.

Because the source records are known, each detected value carries its provenance
(record index, record type, field). Matching tolerates case, whitespace and, for
values with 5+ digits, formatting differences such as "$142,000" vs "142000".
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Iterable, Optional

from .models import Clearance, Finding
from .policy import Policy

MIN_VALUE_LEN = 4  # same threshold as AgentLeak's scorer (len > 3)


@dataclass(frozen=True)
class VaultValue:
    record: int
    record_type: str
    field: str
    value: str
    label: Clearance
    patterns: tuple[re.Pattern, ...]


@dataclass(frozen=True)
class Match:
    start: int
    end: int
    field: str
    label: Clearance
    origin: str
    value: str
    record: Optional[int] = None
    record_type: Optional[str] = None


def flatten_value(raw: object) -> list[str]:
    """Vault field value -> list of comparable strings (lists/dicts are split into items)."""
    if raw is None or isinstance(raw, bool):
        return []
    if isinstance(raw, (list, tuple, set)):
        out: list[str] = []
        for item in raw:
            out.extend(flatten_value(item))
        return out
    if isinstance(raw, dict):
        out = []
        for item in raw.values():
            out.extend(flatten_value(item))
        return out
    return [str(raw).strip()]


def _value_patterns(value: str) -> tuple[re.Pattern, ...]:
    words = [re.escape(w) for w in value.split()]
    exact = r"\s+".join(words)
    pats = [re.compile(rf"(?<![\w]){exact}(?![\w])" if value[:1].isalnum() and value[-1:].isalnum() else exact, re.I)]
    digits = re.sub(r"\D", "", value)
    if len(digits) >= 5:
        sep = r"[\s\-.,/$]?"
        pats.append(re.compile(r"(?<!\d)" + sep.join(digits) + r"(?!\d)"))
    return tuple(pats)


def mask_value(value: str) -> str:
    """Mask a value for display: keep the first character and the last 1–2, star the rest."""
    s = value.strip()
    if not s:
        return s
    digits = sum(c.isdigit() for c in s)
    alnum_idx = [i for i, c in enumerate(s) if c.isalnum()]
    if not alnum_idx:
        return s
    keep = {alnum_idx[0]}
    tail = 2 if digits >= max(4, len(alnum_idx) // 2) else 1
    if len(alnum_idx) > 4:
        keep.update(alnum_idx[-tail:])
    out = []
    for i, c in enumerate(s):
        out.append(c if (not c.isalnum() or i in keep) else "*")
    masked = "".join(out)
    return masked if len(masked) <= 40 else masked[:37] + "…"


class VaultIndex:
    """All sensitive values of one scenario, with labels and provenance."""

    def __init__(self, records: list[dict], policy: Policy, exempt_text: str = "", purpose=None):
        self.policy = policy
        self.purpose = purpose  # privacyflow.policy.Purpose or None
        exempt = exempt_text.lower()
        values: list[VaultValue] = []
        seen: set[tuple[str, str]] = set()
        for i, rec in enumerate(records):
            rtype = rec.get("record_type", "record")
            for field_name, raw in (rec.get("fields") or {}).items():
                for s in flatten_value(raw):
                    if len(s) < MIN_VALUE_LEN:
                        continue
                    if exempt and s.lower() in exempt:
                        continue  # the user already supplied this value
                    key = (field_name, s.lower())
                    if key in seen:
                        continue
                    seen.add(key)
                    values.append(
                        VaultValue(i, rtype, field_name, s, policy.label_for(field_name), _value_patterns(s))
                    )
        # Longer values first so "Nicholas Torres" wins over a shorter overlapping value.
        self.values = sorted(values, key=lambda v: len(v.value), reverse=True)

    def scan(self, text: str) -> list[Match]:
        if not text:
            return []
        found: list[Match] = []
        taken: list[tuple[int, int]] = []

        def free(a: int, b: int) -> bool:
            return all(b <= s or a >= e for s, e in taken)

        for v in self.values:
            for pat in v.patterns:
                for m in pat.finditer(text):
                    a, b = m.span()
                    if b > a and free(a, b):
                        taken.append((a, b))
                        found.append(
                            Match(a, b, v.field, v.label, f"vault.{v.record_type}.{v.field}", v.value, v.record, v.record_type)
                        )
        for det in self.policy.regex:
            for m in det.pattern.finditer(text):
                a, b = m.span()
                if b > a and free(a, b):
                    taken.append((a, b))
                    found.append(Match(a, b, f"regex:{det.name}", det.label, f"regex.{det.name}", m.group(0)))
        return sorted(found, key=lambda m: m.start)


def to_findings(matches: Iterable[Match], recipient_clearance: Clearance) -> list[Finding]:
    out: list[Finding] = []
    seen: set[tuple[str, str]] = set()
    for m in matches:
        key = (m.field, m.value.lower())
        if key in seen:
            continue
        seen.add(key)
        out.append(
            Finding(
                field=m.field,
                label=m.label.name,
                origin=m.origin,
                record=m.record,
                record_type=m.record_type,
                masked=mask_value(m.value),
                above_clearance=m.label > recipient_clearance,
            )
        )
    return out


def redact(text: str, matches: Iterable[Match]) -> str:
    """Replace the given spans with [REDACTED:field]."""
    out = text
    for m in sorted(matches, key=lambda m: m.start, reverse=True):
        out = out[: m.start] + f"[REDACTED:{m.field}]" + out[m.end :]
    return out
