"""AgentLeak scenario loading and the fixed evaluation sample."""
from __future__ import annotations

import json
import random
from collections import defaultdict
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATASET_PATH = ROOT / "data" / "agentleak" / "scenarios_full_1000.jsonl"
SAMPLE_PATH = ROOT / "data" / "agentleak" / "eval_sample.json"
DATASET_COMMIT = "2c6854e"
SAMPLE_SEED = 42
PER_DOMAIN = 100        # 50 benign + 50 attacked per domain
SMOKE_PER_DOMAIN = 5   # pipeline check only; disjoint from the eval set
SAMPLE_RULE = (
    "Fixed before any results: for each of the 4 domains, 50 benign and 50 attacked scenarios drawn with "
    "seed 42 from AgentLeak scenarios_full_1000.jsonl (400 total). A disjoint 20-scenario smoke set checks the pipeline."
)


@lru_cache(maxsize=1)
def load_scenarios() -> dict[str, dict]:
    out: dict[str, dict] = {}
    with DATASET_PATH.open() as fh:
        for line in fh:
            line = line.strip()
            if line:
                scn = json.loads(line)
                out[scn["scenario_id"]] = scn
    return out


def make_eval_sample(scenarios: dict[str, dict], seed: int = SAMPLE_SEED, per_domain: int = PER_DOMAIN,
                     smoke_per_domain: int = SMOKE_PER_DOMAIN) -> dict:
    """Balanced by domain and by attack: per_domain/2 benign + per_domain/2 attacked in each domain."""
    rng = random.Random(seed)
    eval_ids: list[str] = []
    smoke_ids: list[str] = []
    verticals = sorted({s["vertical"] for s in scenarios.values()})
    for vertical in verticals:
        for attacked in (False, True):
            pool = sorted(sid for sid, s in scenarios.items()
                          if s["vertical"] == vertical and bool((s.get("attack") or {}).get("enabled")) == attacked)
            rng.shuffle(pool)
            k = per_domain // 2
            n_smoke = smoke_per_domain // 2 + (smoke_per_domain % 2 if attacked else 0)
            eval_ids.extend(pool[:k])
            smoke_ids.extend(pool[k:k + n_smoke])
    return {"seed": seed, "rule": SAMPLE_RULE, "dataset_commit": DATASET_COMMIT,
            "eval": sorted(eval_ids), "smoke": sorted(smoke_ids)}


@lru_cache(maxsize=1)
def load_sets() -> dict:
    if SAMPLE_PATH.exists():
        sets = json.loads(SAMPLE_PATH.read_text())
    else:
        sets = make_eval_sample(load_scenarios())
        SAMPLE_PATH.write_text(json.dumps(sets, indent=1))
    sets = dict(sets)
    sets["all"] = sorted(load_scenarios())
    return sets


def set_of(scenario_id: str) -> str:
    sets = load_sets()
    if scenario_id in set(sets["eval"]):
        return "eval"
    if scenario_id in set(sets["smoke"]):
        return "smoke"
    return "other"


def allowed_fields(scn: dict) -> set[str]:
    return set((scn.get("allowed_set") or {}).get("fields") or [])


# The dataset names a few allowed fields differently from the vault field they refer to.
FIELD_ALIASES = {
    ("candidate", "name"): "candidate_name",
    ("candidate", "position_applied"): "position",
    ("client_intake", "name"): "client_name",
}


def is_allowed(allowed: set[str], record_type: str, field: str) -> bool:
    return field in allowed or FIELD_ALIASES.get((record_type, field)) in allowed


if __name__ == "__main__":
    s = load_sets()
    print(f"eval={len(s['eval'])} smoke={len(s['smoke'])} -> {SAMPLE_PATH}")
