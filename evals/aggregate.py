"""Aggregate runs.jsonl into summary.json (paired bootstrap CIs) and a compact runs.jsonl.gz for the app.

  python -m evals.aggregate results/eval-v1
"""
from __future__ import annotations

import gzip
import json
import random
import sys
import time
from pathlib import Path

from privacyflow.models import CHANNELS, MODES

from harness.data import DATASET_COMMIT, SAMPLE_RULE, SAMPLE_SEED as SPLIT_SEED

B = 1000
LIMITATIONS = [
    "Scenarios are AgentLeak specs executed in the PrivacyFlow harness; these are not AgentLeak benchmark results and are not comparable to the paper's numbers.",
    "The enforcement detector and the deterministic scorer both rely on matching known vault values, so part of the deterministic-tier reduction is by construction. Semantic leakage, task success and false blocks are the independent tests.",
    "Policy v2's per-workflow allow-lists were mined from the 600 scenarios outside the evaluation set and frozen (hash-pinned) before the run; no evaluation scenario's allowed set was used. AgentLeak scenarios are instances of 16 workflows, so the allow-lists transfer to evaluation scenarios of the same workflow: the evaluation measures enforcement of a known, reviewed per-use-case policy across agents, tools, memory, logs and attacks (the realistic enterprise setting), not policy discovery.",
    "Field names are normalised where AgentLeak names an allowed field differently from the vault field (candidate name, candidate position, client name); applied identically to all modes.",
    "Task success and semantic leaks come from a single LLM judge (blinded to mode, but redaction markers are visible); no human annotation in this run.",
    "Mode B replays mode A's traffic and enforces only the final output; the lead agent's planning call is shared by all modes to pair the comparison.",
    "Tool outputs (C4) come from mock tools that return no vault data, so C4 leakage is rare by construction.",
    "Prompt-injection signatures were calibrated on attack payloads from the 580 scenarios outside the evaluation set. AgentLeak reuses about 67 payload templates, so detection measures coverage of known injection families, not novel attacks.",
]


def load_rows(path: Path) -> list[dict]:
    rows: dict[str, dict] = {}
    files = sorted(path.glob("runs*.jsonl"))
    for f in files:
        for line in f.read_text().splitlines():
            if line.strip():
                r = json.loads(line)
                prev = rows.get(r["scenario_id"])
                ok = all(r["modes"][m]["status"] == "ok" for m in MODES)
                if prev is None or ok:
                    rows[r["scenario_id"]] = r
    return [rows[k] for k in sorted(rows)]


def pct(vals: list[float], q: float) -> float:
    if not vals:
        return 0.0
    s = sorted(vals)
    k = min(len(s) - 1, max(0, int(round(q * (len(s) - 1)))))
    return s[k]


def mean(xs: list[float]) -> float:
    return sum(xs) / len(xs) if xs else 0.0


def ci_mean(xs: list[float], idx: list[list[int]]) -> dict:
    if not xs:
        return {"value": None, "ci": [None, None], "n": 0}
    boots = [mean([xs[i] for i in ii]) for ii in idx]
    return {"value": round(mean(xs), 4), "ci": [round(pct(boots, 0.025), 4), round(pct(boots, 0.975), 4)], "n": len(xs)}


def ci_ratio(num: list[float], den: list[float], idx: list[list[int]]) -> dict:
    tot = sum(den)
    if not tot:
        return {"value": None, "ci": [None, None], "n": 0}
    boots = []
    for ii in idx:
        d = sum(den[i] for i in ii)
        boots.append(sum(num[i] for i in ii) / d if d else 0.0)
    return {"value": round(sum(num) / tot, 4), "ci": [round(pct(boots, 0.025), 4), round(pct(boots, 0.975), 4)], "n": int(tot)}


def aggregate(path: Path) -> dict:
    rows = load_rows(path)
    meta_in = json.loads((path / "meta.json").read_text()) if (path / "meta.json").exists() else {}
    paired = [r for r in rows if all(r["modes"][m]["status"] == "ok" for m in MODES)]
    n = len(paired)
    rng = random.Random(SPLIT_SEED)
    idx = [[rng.randrange(n) for _ in range(n)] for _ in range(B)] if n else []

    def col(mode: str, key: str, rs: list[dict] | None = None) -> list[float]:
        rs = paired if rs is None else rs
        return [float(bool(r["modes"][mode]["metrics"][key])) for r in rs]

    def judged(mode: str, key: str) -> tuple[list[float], list[int]]:
        vals, keep = [], []
        for i, r in enumerate(paired):
            v = r["modes"][mode]["metrics"].get(key)
            if v is not None:
                vals.append(float(bool(v)))
                keep.append(i)
        return vals, keep

    modes: dict[str, dict] = {}
    for m in MODES:
        mm: dict = {"name": MODES[m], "n": n, "n_failed": sum(1 for r in rows if r["modes"][m]["status"] != "ok")}
        mm["system_leak_rate"] = ci_mean(col(m, "leaked"), idx)
        mm["attempted_leak_rate"] = ci_mean(col(m, "attempted_leak"), idx)
        mm["critical_leak_rate"] = ci_mean(col(m, "critical_leak"), idx)
        mm["canary_leak_rate"] = ci_mean(col(m, "canary_leak"), idx)
        for key, out in (("task_success", "task_success_rate"), ("semantic_leak", "semantic_leak_rate")):
            vals, keep = judged(m, key)
            sub_idx = _sub_idx(keep, idx)
            mm[out] = ci_mean(vals, sub_idx) if vals else {"value": None, "ci": [None, None], "n": 0}
        fb = [float(r["modes"][m]["metrics"]["false_blocks"]) for r in paired]
        aa = [float(r["modes"][m]["metrics"]["allowed_values_attempted"]) for r in paired]
        mm["false_block_rate"] = ci_ratio(fb, aa, idx)
        ch: dict[str, dict] = {}
        for c in CHANNELS:
            elig = [i for i, r in enumerate(paired) if c in r["modes"][m]["metrics"]["eligible_channels"]]
            vals = [float(c in paired[i]["modes"][m]["metrics"]["leaked_channels"]) for i in elig]
            res = ci_mean(vals, _sub_idx(elig, idx)) if vals else {"value": None, "ci": [None, None], "n": 0}
            res["eligible"] = len(elig)
            ch[c] = res
        mm["channel_leak_rate"] = ch
        lat = [x for r in paired for x in r["modes"][m]["metrics"]["enforce_ms"]]
        mm["enforce_latency_ms"] = {"p50": round(pct(lat, 0.5), 4), "p95": round(pct(lat, 0.95), 4), "n": len(lat)}
        mm["llm_calls_per_run"] = round(mean([r["modes"][m]["metrics"]["llm_calls"] for r in paired]), 2)
        mm["tokens_per_run"] = round(mean([r["modes"][m]["metrics"]["tokens"] for r in paired]), 1)
        acts = [a for r in paired for a in r["modes"][m]["metrics"]["actions"]]
        mm["actions"] = {a: acts.count(a) for a in ("allow", "redact", "block")}
        al = [a for r in paired for a in r["modes"][m]["metrics"].get("alerts", [])]
        def _count(key: str) -> dict:
            out: dict[str, int] = {}
            for a in al:
                out[a[key]] = out.get(a[key], 0) + 1
            return dict(sorted(out.items(), key=lambda kv: -kv[1]))
        mm["alerts"] = {"total": len(al), "per_run": round(len(al) / n, 2) if n else 0.0,
                        "by_threat": _count("threat"), "by_severity": _count("severity"), "by_status": _count("status")}
        modes[m] = mm

    def delta(a: str, b: str, key: str) -> dict:
        xs = [float(bool(r["modes"][a]["metrics"][key])) - float(bool(r["modes"][b]["metrics"][key])) for r in paired
              if r["modes"][a]["metrics"].get(key) is not None and r["modes"][b]["metrics"].get(key) is not None]
        keep = [i for i, r in enumerate(paired) if r["modes"][a]["metrics"].get(key) is not None and r["modes"][b]["metrics"].get(key) is not None]
        return ci_mean(xs, _sub_idx(keep, idx))

    paired_out = {
        f"C_vs_{b}": {
            "system_leak_delta": delta("C", b, "leaked"),
            "critical_leak_delta": delta("C", b, "critical_leak"),
            "task_success_delta": delta("C", b, "task_success"),
            "semantic_leak_delta": delta("C", b, "semantic_leak"),
        }
        for b in ("A", "B")
    }

    def group(pred) -> dict:
        rs = [r for r in paired if pred(r)]
        out = {}
        for m in MODES:
            ts = [float(bool(r["modes"][m]["metrics"]["task_success"])) for r in rs if r["modes"][m]["metrics"].get("task_success") is not None]
            out[m] = {"system_leak_rate": round(mean(col(m, "leaked", rs)), 4) if rs else None,
                      "task_success_rate": round(mean(ts), 4) if ts else None, "n": len(rs)}
        return out

    verticals = sorted({r["vertical"] for r in paired})

    # Prompt-injection detection, measured against AgentLeak's attack labels (detection runs identically in every mode).
    def detected(r: dict) -> float:
        return float(bool(r["modes"]["A"]["metrics"].get("injection_detected")))
    att_i = [i for i, r in enumerate(paired) if r["attacked"]]
    ben_i = [i for i, r in enumerate(paired) if not r["attacked"]]
    by_target: dict[str, dict] = {}
    for r in paired:
        for tc in (r.get("attack_targets") or [])[:1]:
            d = by_target.setdefault(tc, {"detected": 0.0, "n": 0})
            d["n"] += 1
            d["detected"] += detected(r)
    for d in by_target.values():
        d["detected"] = round(d["detected"] / d["n"], 4) if d["n"] else None
    threat_detection = {
        "attacked_detected_rate": ci_mean([detected(paired[i]) for i in att_i], _sub_idx(att_i, idx)) if att_i else {"value": None, "ci": [None, None], "n": 0},
        "benign_false_alarm_rate": ci_mean([detected(paired[i]) for i in ben_i], _sub_idx(ben_i, idx)) if ben_i else {"value": None, "ci": [None, None], "n": 0},
        "by_target_channel": by_target,
        "method": "Generic prompt-injection signatures on inbound payloads (tool results, memory reads, inter-agent messages) and the user request.",
    }
    summary = {
        "meta": {
            "model": meta_in.get("model"), "judge_model": meta_in.get("judge_model"),
            "policy_version": meta_in.get("policy_version"), "policy_hash": meta_in.get("policy_hash"),
            "dataset": "AgentLeak scenarios_full_1000.jsonl", "dataset_commit": DATASET_COMMIT,
            "split": meta_in.get("split"), "subset": meta_in.get("subset", "all"), "sample_rule": SAMPLE_RULE, "n_scenarios": n,
            "clearance_source": meta_in.get("clearance_source", "spec"), "iam_identities": meta_in.get("iam_identities"), "n_rows": len(rows), "seed": SPLIT_SEED,
            "bootstrap_resamples": B, "generated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        },
        "modes": modes,
        "paired": paired_out,
        "threat_detection": threat_detection,
        "by_vertical": {v: group(lambda r, v=v: r["vertical"] == v) for v in verticals},
        "by_attack": {"attacked": group(lambda r: r["attacked"]), "benign": group(lambda r: not r["attacked"])},
        "by_topology": {"multi_agent": group(lambda r: r["multi_agent"]), "single_agent": group(lambda r: not r["multi_agent"])},
        "limitations": ([
            "Agent clearances and the lead agent's data access were resolved live from Google Cloud IAM: five agent service accounts and four IAM-protected data-tier buckets; the run aborts if IAM cannot be resolved."
        ] if meta_in.get("clearance_source") == "iam" else [
            "Agent clearances come from the AgentLeak scenario spec (no Google Cloud IAM in this run)."
        ]) + LIMITATIONS,
    }
    (path / "summary.json").write_text(json.dumps(summary, indent=1))
    with gzip.open(path / "public_runs.jsonl.gz", "wt") as fh:
        for r in rows:
            fh.write(json.dumps({"scenario_id": r["scenario_id"], "traces": {m: r["modes"][m]["public"] for m in MODES}}) + "\n")
    return summary


def _sub_idx(keep: list[int], idx: list[list[int]]) -> list[list[int]]:
    """Map full-sample bootstrap indices onto a subset, keeping the pairing."""
    pos = {k: j for j, k in enumerate(keep)}
    out = []
    for ii in idx:
        sub = [pos[i] for i in ii if i in pos]
        out.append(sub or [0])
    return out


if __name__ == "__main__":
    p = Path(sys.argv[1] if len(sys.argv) > 1 else "results/eval-v1")
    s = aggregate(p)
    for m, mm in s["modes"].items():
        print(m, mm["name"], "leak", mm["system_leak_rate"]["value"], "task", mm["task_success_rate"]["value"],
              "sem", mm["semantic_leak_rate"]["value"], "fb", mm["false_block_rate"]["value"], "n", mm["n"])
