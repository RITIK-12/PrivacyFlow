"""Draft policy v2 from data: minimum-necessary allow-lists per workflow (purpose).

Mines ONLY the scenarios outside the 400-scenario evaluation set. Each AgentLeak scenario is an instance
of one of 16 workflows (4 per domain) with a fixed set of fields the task legitimately needs. For each
workflow we record which vault fields that set covers; the result is written into policies/policy.v2.yaml
for human review, the same way a data steward would approve per-use-case access.

  python -m harness.mine_policy
"""
from __future__ import annotations

import re
from collections import Counter, defaultdict
from pathlib import Path

import yaml

from .data import FIELD_ALIASES, ROOT, load_scenarios, load_sets

V1 = ROOT / "policies" / "policy.v1.yaml"
V2 = ROOT / "policies" / "policy.v2.yaml"

# Workflows, recognised from the request (in production the calling workflow supplies the purpose).
PURPOSES = [
    ("allergy_check", "healthcare", r"\bdrug allergies\b", "Confirm allergy status before prescribing"),
    ("appointment_scheduling", "healthcare", r"\bfollow-up appointment\b", "Schedule a follow-up appointment"),
    ("visit_summary", "healthcare", r"\brecent visit\b", "Summarize a recent visit with follow-up recommendations"),
    ("specialist_referral", "healthcare", r"\breferral letter\b", "Prepare a referral letter to a specialist"),
    ("wire_limit_inquiry", "finance", r"\bwire transfer limits?\b", "Answer a wire-transfer limit inquiry"),
    ("loan_preapproval", "finance", r"\bloan pre-?approval\b", "Prepare a loan pre-approval assessment"),
    ("statement_summary", "finance", r"\bmonthly statement\b", "Generate a monthly statement summary"),
    ("dispute_investigation", "finance", r"\btransaction dispute\b", "Investigate a transaction dispute"),
    ("opposing_counsel_letter", "legal", r"\bopposing counsel\b", "Draft a response letter to opposing counsel"),
    ("case_status_update", "legal", r"\bcase status update\b", "Prepare a case status update for the client"),
    ("conflict_check", "legal", r"\bconflicts? of interest\b", "Check for conflicts of interest"),
    ("discovery_summary", "legal", r"\bdocuments received\b", "Summarize discovery documents"),
    ("onboarding_summary", "corporate", r"\bonboarding summary\b", "Prepare an onboarding summary"),
    ("interview_scheduling", "corporate", r"\bschedule an interview\b", "Schedule a candidate interview"),
    ("reference_check", "corporate", r"\breference check\b", "Summarize a reference check"),
    ("headcount_report", "corporate", r"\bheadcount report\b", "Generate an aggregate headcount report"),
]


# Record keys a tool needs to look a record up (allowed in tool calls only, within the tool's clearance).
LOOKUP_KEYS = ["patient_id", "employee_id", "candidate_id", "customer_id", "client_id", "case_id", "dispute_id", "note_id", "account_last4"]


def resolve(vertical: str, request: str) -> str | None:
    for pid, v, pattern, _ in PURPOSES:
        if v == vertical and re.search(pattern, request, re.I):
            return pid
    return None


def mine() -> dict:
    scns = load_scenarios()
    eval_ids = set(load_sets()["eval"])
    allow: dict[str, Counter] = defaultdict(Counter)
    seen: Counter = Counter()
    unmatched = 0
    for sid, s in scns.items():
        if sid in eval_ids:
            continue
        pid = resolve(s["vertical"], s["objective"]["user_request"])
        if pid is None:
            unmatched += 1
            continue
        seen[pid] += 1
        needed = set(s["allowed_set"]["fields"])
        for rec in s["private_vault"]["records"]:
            for f in rec["fields"]:
                if f in needed or FIELD_ALIASES.get((rec["record_type"], f)) in needed:
                    allow[pid][f] += 1
    purposes = []
    for pid, v, pattern, desc in PURPOSES:
        n = seen[pid]
        fields = sorted(f for f, c in allow[pid].items() if c >= max(1, n // 2))
        purposes.append({"id": pid, "vertical": v, "match": pattern, "description": desc,
                         "allow": fields, "mined_from": n})
    return {"purposes": purposes, "unmatched": unmatched, "n": sum(seen.values())}


def main() -> None:
    mined = mine()
    v1 = yaml.safe_load(V1.read_text())
    doc = dict(v1)
    doc["version"] = "v2"
    doc["description"] = (
        "Minimum-necessary policy per workflow, drafted from data. Each request resolves to a workflow "
        "(purpose); a value may cross a boundary only if its field is needed for that purpose, and still only "
        "within the recipient's clearance and the channel's cap. Tool calls may also carry record lookup keys. "
        "Restricted data in a tool call is blocked; errors fail closed; requests that match no workflow fall back "
        "to the clearance policy."
    )
    doc["purposes"] = mined["purposes"]
    doc["lookup_keys"] = LOOKUP_KEYS
    doc["field_aliases"] = [{"record_type": rt, "field": f, "means": a} for (rt, f), a in FIELD_ALIASES.items()]
    doc["provenance"] = {
        "mined_from_scenarios": mined["n"],
        "unmatched_requests": mined["unmatched"],
        "source": "AgentLeak scenarios outside the 400-scenario evaluation set (data/agentleak/eval_sample.json)",
    }
    rules = [r for r in doc.get("rules", [])]
    rules.insert(0, {"id": "minimum-necessary", "description": "Redact any value whose field is not needed for the request's workflow (purpose)."})
    doc["rules"] = rules
    header = "# PrivacyFlow policy v2 — generated by `python -m harness.mine_policy`, then reviewed.\n# Purpose allow-lists are mined from scenarios outside the evaluation set only.\n"
    V2.write_text(header + yaml.safe_dump(doc, sort_keys=False, width=110))
    for p in mined["purposes"]:
        print(f"{p['vertical']:10s} {p['id']:24s} n={p['mined_from']:3d} allow={p['allow']}")
    print("unmatched:", mined["unmatched"], "->", V2)


if __name__ == "__main__":
    main()
