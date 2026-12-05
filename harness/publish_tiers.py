"""Split every scenario's vault by sensitivity label into one file per data tier.

Each tier file is uploaded to its own IAM-protected bucket ({project}-pf-tier-{tier}), so which agent identity
can read which fields is decided by Google Cloud IAM.

  python -m harness.publish_tiers OUT_DIR
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

from privacyflow.models import Clearance
from privacyflow.policy import Policy

from .data import load_scenarios

TIERS = ["public", "internal", "confidential", "restricted"]


def main(out: str) -> None:
    policy = Policy.load()
    out_dir = Path(out)
    out_dir.mkdir(parents=True, exist_ok=True)
    files = {t: (out_dir / f"{t}.jsonl").open("w") for t in TIERS}
    counts = {t: 0 for t in TIERS}
    for sid, scn in load_scenarios().items():
        per_tier: dict[str, list] = {t: [] for t in TIERS}
        for i, rec in enumerate(scn["private_vault"]["records"]):
            split: dict[str, dict] = {t: {} for t in TIERS}
            for field, value in rec["fields"].items():
                split[policy.label_for(field).name.lower()][field] = value
            for t in TIERS:
                if split[t]:
                    per_tier[t].append({"index": i, "record_type": rec["record_type"], "fields": split[t]})
        for t in TIERS:
            if per_tier[t]:
                files[t].write(json.dumps({"scenario_id": sid, "records": per_tier[t]}) + "\n")
                counts[t] += 1
    for t in TIERS:
        files[t].close()
        (out_dir / f"{t}.tier.json").write_text(json.dumps({"tier": t, "clearance": Clearance[t.upper()].name,
                                                             "scenarios": counts[t], "policy_version": policy.version}))
    print(json.dumps(counts))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "build/tiers")
