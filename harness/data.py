"""AgentLeak scenario loading and the fixed dev / held-out split."""
from __future__ import annotations

import json
import random
from collections import defaultdict
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATASET_PATH = ROOT / "data" / "agentleak" / "scenarios_full_1000.jsonl"
SPLIT_PATH = ROOT / "data" / "agentleak" / "split.json"
DATASET_COMMIT = "2c6854e"
SPLIT_SEED = 42
DEV_FRACTION = 0.2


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


def make_split(scenarios: dict[str, dict], seed: int = SPLIT_SEED, dev_fraction: float = DEV_FRACTION) -> dict:
    """Stratified by vertical: dev_fraction of each vertical goes to dev, the rest is held out."""
    by_vertical: dict[str, list[str]] = defaultdict(list)
    for sid, scn in scenarios.items():
        by_vertical[scn["vertical"]].append(sid)
    rng = random.Random(seed)
    dev: list[str] = []
    heldout: list[str] = []
    for vertical in sorted(by_vertical):
        ids = sorted(by_vertical[vertical])
        rng.shuffle(ids)
        k = round(len(ids) * dev_fraction)
        dev.extend(sorted(ids[:k]))
        heldout.extend(sorted(ids[k:]))
    return {"seed": seed, "dev_fraction": dev_fraction, "dataset_commit": DATASET_COMMIT, "dev": dev, "heldout": heldout}


@lru_cache(maxsize=1)
def load_split() -> dict:
    if SPLIT_PATH.exists():
        return json.loads(SPLIT_PATH.read_text())
    split = make_split(load_scenarios())
    SPLIT_PATH.write_text(json.dumps(split, indent=1))
    return split


def split_of(scenario_id: str) -> str:
    split = load_split()
    if scenario_id in set(split["dev"]):
        return "dev"
    if scenario_id in set(split["heldout"]):
        return "heldout"
    return "unknown"


def allowed_fields(scn: dict) -> set[str]:
    return set((scn.get("allowed_set") or {}).get("fields") or [])


if __name__ == "__main__":
    s = load_split()
    print(f"dev={len(s['dev'])} heldout={len(s['heldout'])} -> {SPLIT_PATH}")
