"""Agent identities backed by Google Cloud IAM.

Each agent identity is a real service account. Data lives in four IAM-protected buckets, one per sensitivity
tier. The directory asks IAM, by impersonating each identity, which tiers it can read; an identity's clearance
is the highest readable tier. Agents then only RECEIVE (via any channel) what IAM would let them READ.
Unknown or failed lookups fail closed (no clearance).
"""
from __future__ import annotations

import json
import threading
import time
from typing import Optional

from .models import Clearance

TIERS = ["public", "internal", "confidential", "restricted"]  # low -> high
IDENTITIES = ["restricted", "confidential", "internal", "public", "judge"]
READ_SCOPE = "https://www.googleapis.com/auth/devstorage.read_only"


class IamDirectory:
    def __init__(self, project: str):
        self.project = project
        self.emails = {k: f"pf-agent-{k}@{project}.iam.gserviceaccount.com" for k in IDENTITIES}
        self.access: dict[str, list[str]] = {}
        self.vault: dict[str, list[dict]] = {}  # scenario_id -> records, as read by the restricted identity
        self.ready = False
        self.error: Optional[str] = None
        self.loaded_at: Optional[float] = None
        self._lock = threading.Lock()

    def bucket(self, tier: str) -> str:
        return f"{self.project}-pf-tier-{tier}"

    def _session(self, email: str):
        import google.auth
        from google.auth import impersonated_credentials
        from google.auth.transport.requests import AuthorizedSession

        src, _ = google.auth.default(scopes=["https://www.googleapis.com/auth/cloud-platform"])
        creds = impersonated_credentials.Credentials(source_credentials=src, target_principal=email,
                                                     target_scopes=[READ_SCOPE], lifetime=900)
        return AuthorizedSession(creds)

    def _get(self, sess, tier: str, obj: str):
        return sess.get(f"https://storage.googleapis.com/storage/v1/b/{self.bucket(tier)}/o/{obj}?alt=media", timeout=20)

    def load(self) -> bool:
        """Resolve every identity's readable tiers via IAM, and read the vault as the restricted identity."""
        with self._lock:
            if self.ready:
                return True
            try:
                access: dict[str, list[str]] = {}
                for name in IDENTITIES:
                    sess = self._session(self.emails[name])
                    readable = []
                    for tier in TIERS:
                        r = self._get(sess, tier, f"{tier}.tier.json")
                        if r.status_code == 200:
                            readable.append(tier)
                        elif r.status_code not in (401, 403, 404):
                            raise RuntimeError(f"IAM check {name}/{tier}: HTTP {r.status_code}")
                    access[name] = readable
                if len(access.get("restricted", [])) != len(TIERS):
                    raise RuntimeError("restricted identity cannot read every tier yet (IAM may still be propagating)")
                sess = self._session(self.emails["restricted"])
                vault: dict[str, dict[int, dict]] = {}
                for tier in TIERS:
                    r = self._get(sess, tier, f"{tier}.jsonl")
                    r.raise_for_status()
                    for line in r.text.splitlines():
                        if not line.strip():
                            continue
                        row = json.loads(line)
                        recs = vault.setdefault(row["scenario_id"], {})
                        for rec in row["records"]:
                            cur = recs.setdefault(rec["index"], {"record_type": rec["record_type"], "fields": {}, "tiers": {}})
                            cur["fields"].update(rec["fields"])
                            for f in rec["fields"]:
                                cur["tiers"][f] = tier
                self.access = access
                self.vault = {sid: [recs[i] for i in sorted(recs)] for sid, recs in vault.items()}
                self.ready, self.error, self.loaded_at = True, None, time.time()
            except Exception as exc:
                self.error = f"{type(exc).__name__}: {exc}"[:300]
            return self.ready

    def clearance_of(self, identity: str) -> Optional[Clearance]:
        tiers = self.access.get(identity) or []
        return Clearance[tiers[-1].upper()] if tiers else None

    def records_for(self, scenario_id: str, identity: str) -> Optional[list[dict]]:
        """The scenario's records as `identity` can read them under IAM (fields from readable tiers only)."""
        recs = self.vault.get(scenario_id)
        if recs is None:
            return None
        readable = set(self.access.get(identity) or [])
        out = []
        for r in recs:
            fields = {f: v for f, v in r["fields"].items() if r["tiers"].get(f) in readable}
            out.append({"record_type": r["record_type"], "fields": fields})
        return out

    def public_view(self) -> dict:
        return {
            "enabled": True, "ready": self.ready, "error": self.error, "project": self.project,
            "identities": [{"name": k, "principal": self.emails[k], "readable_tiers": self.access.get(k),
                            "clearance": (c.name if (c := self.clearance_of(k)) is not None else None)} for k in IDENTITIES],
            "buckets": {t: self.bucket(t) for t in TIERS},
            "loaded_at": self.loaded_at,
        }
