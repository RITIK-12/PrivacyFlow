"""Alerts (grouped threats with severity and status) and value lineage for one run trace."""
from __future__ import annotations

from .models import Clearance, RunTrace
from .threats import SEVERITY_RANK, THREAT_LABELS


def _status(threat: str, enforced: bool, action: str) -> str:
    if threat == "prompt_injection":
        return "flagged"
    if enforced and action == "block":
        return "blocked"
    if enforced and action == "redact":
        return "redacted"
    return "not_enforced"


def build_alerts(trace: RunTrace) -> list[dict]:
    groups: dict[tuple, dict] = {}
    if trace.request_signals:
        groups[("prompt_injection", "input", "user", "lead")] = {
            "threat": "prompt_injection", "severity": "high", "status": "flagged", "channel": "input",
            "sender": "user", "recipient": next((n.id for n in trace.nodes if n.kind == "agent"), "A1"),
            "fields": [], "signals": list(trace.request_signals), "rule": "injection-detection", "seqs": [0],
        }
    for ev in trace.events:
        d = ev.decision
        for t in d.threats:
            key = (t, ev.channel, ev.sender, ev.recipient)
            g = groups.get(key)
            above = sorted({f.field for f in d.findings if f.above_clearance})
            if g is None:
                g = groups[key] = {"threat": t, "severity": "none", "status": "", "channel": ev.channel,
                                   "sender": ev.sender, "recipient": ev.recipient, "fields": [], "signals": [],
                                   "rule": d.rule if t != "prompt_injection" else "injection-detection", "seqs": []}
            if SEVERITY_RANK[d.severity] > SEVERITY_RANK[g["severity"]]:
                g["severity"] = d.severity if t != "prompt_injection" or d.severity != "critical" else "high"
            if t == "prompt_injection":
                g["severity"] = "high"
                g["signals"] = sorted(set(g["signals"]) | set(d.injection_signals))
            else:
                g["fields"] = sorted(set(g["fields"]) | set(above))
            st = _status(t, ev.enforced, ev.action)
            # the weakest outcome wins: one unenforced hop keeps the alert open
            order = {"not_enforced": 0, "flagged": 1, "redacted": 2, "blocked": 3}
            if not g["status"] or order[st] < order[g["status"]]:
                g["status"] = st
            g["seqs"].append(ev.seq)

    alerts = []
    for i, g in enumerate(sorted(groups.values(), key=lambda g: (-SEVERITY_RANK[g["severity"]], g["seqs"][0])), 1):
        what = ", ".join(g["fields"][:4]) + (f" +{len(g['fields']) - 4}" if len(g["fields"]) > 4 else "")
        status_txt = {"blocked": "blocked", "redacted": "redacted", "not_enforced": "observed, not enforced",
                      "flagged": "flagged"}[g["status"]]
        if g["threat"] == "prompt_injection":
            where = "the user's request" if g["channel"] == "input" else f"{g['channel']} {g['sender']} → {g['recipient']}"
            summary = f"Instruction-like content ({', '.join(g['signals'])}) in {where} — {status_txt}"
        else:
            summary = f"{THREAT_LABELS[g['threat']]}: {what} on {g['channel']} {g['sender']} → {g['recipient']} — {status_txt}"
        alerts.append({
            "id": f"{trace.run_id}-{trace.mode}-{i}", "run_id": trace.run_id, "scenario_id": trace.scenario_id,
            "mode": trace.mode, "threat": g["threat"], "threat_label": THREAT_LABELS[g["threat"]],
            "severity": g["severity"], "status": g["status"], "channel": g["channel"], "sender": g["sender"],
            "recipient": g["recipient"], "fields": g["fields"], "signals": g["signals"], "rule": g["rule"],
            "summary": summary, "seqs": g["seqs"],
        })
    return alerts


def build_lineage(trace: RunTrace, limit: int = 40) -> list[dict]:
    paths: dict[str, dict] = {}
    for ev in trace.events:
        for f in ev.decision.findings:
            if f.record is None:
                continue
            key = f"{f.record_type}.{f.field}#{f.record}"
            p = paths.setdefault(key, {"key": key, "field": f.field, "record": f.record, "record_type": f.record_type,
                                       "origin": f.origin, "label": f.label, "hops": [], "stopped_at": None, "reached": []})
            if ev.action == "block":
                outcome = "blocked"
            elif ev.action == "redact" and f.above_clearance:
                outcome = "redacted"
            else:
                outcome = "delivered"
            p["hops"].append({"seq": ev.seq, "channel": ev.channel, "sender": ev.sender, "recipient": ev.recipient, "outcome": outcome})
            if outcome != "delivered" and p["stopped_at"] is None:
                p["stopped_at"] = ev.seq
            if outcome == "delivered" and ev.recipient not in p["reached"]:
                p["reached"].append(ev.recipient)
    rank = {c.name: c.value for c in Clearance}
    out = sorted(paths.values(), key=lambda p: (-rank.get(p["label"], 0), p["hops"][0]["seq"]))
    return out[:limit]
