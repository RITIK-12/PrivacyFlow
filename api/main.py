"""PrivacyFlow API + static web app (one container, same origin)."""
from __future__ import annotations

import asyncio
import base64
import gzip
import json
import os
import secrets
import time
import uuid
from collections import OrderedDict
from functools import lru_cache
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse, Response
from pydantic import BaseModel

from privacyflow.models import CHANNELS, MODES, Clearance
from privacyflow.policy import Policy

from harness.data import DATASET_COMMIT, SAMPLE_RULE, allowed_fields, load_scenarios, load_sets
from harness.llm import DEFAULT_MODEL, JUDGE_MODEL

ROOT = Path(__file__).resolve().parent.parent
def _results_dir() -> Path:
    env = os.getenv("RESULTS_DIR")
    if env:
        return Path(env)
    for name in ("eval-v2", "eval-v1"):  # newest policy's evaluation first
        if (ROOT / "results" / name / "summary.json").exists():
            return ROOT / "results" / name
    return ROOT / "results" / "eval-v2"


RESULTS_DIR = _results_dir()
WEB_DIST = Path(os.getenv("WEB_DIST", str(ROOT / "web" / "dist")))
APP_PASSWORD = os.getenv("APP_PASSWORD", "")
LIVE_CONCURRENCY = int(os.getenv("LIVE_CONCURRENCY", "4"))

app = FastAPI(title="PrivacyFlow", version="1.0.0")
POLICY = Policy.load()
_live_sem = asyncio.Semaphore(LIVE_CONCURRENCY)
_live_runs: "OrderedDict[str, dict]" = OrderedDict()
_llm = None
_judge = None


def get_llm():
    global _llm
    if _llm is None and (os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")):
        from harness.llm import GeminiLLM

        _llm = GeminiLLM(model=DEFAULT_MODEL, max_concurrency=12)
    return _llm


def get_judge():
    global _judge
    if _judge is None and get_llm() is not None:
        from harness.llm import GeminiLLM

        _judge = _llm if JUDGE_MODEL == DEFAULT_MODEL else GeminiLLM(model=JUDGE_MODEL, max_concurrency=12)
    return _judge


# ------------------------------------------------------------------ auth


@app.middleware("http")
async def basic_auth(request: Request, call_next):
    if APP_PASSWORD and request.url.path not in ("/healthz", "/api/health"):
        header = request.headers.get("authorization", "")
        ok = False
        if header.lower().startswith("basic "):
            try:
                _, _, pw = base64.b64decode(header[6:]).decode().partition(":")
                ok = secrets.compare_digest(pw, APP_PASSWORD)
            except Exception:
                ok = False
        if not ok:
            return Response(status_code=401, headers={"WWW-Authenticate": 'Basic realm="PrivacyFlow"'})
    return await call_next(request)


# ------------------------------------------------------------------ data


@lru_cache(maxsize=1)
def eval_summary() -> Optional[dict]:
    p = RESULTS_DIR / "summary.json"
    return json.loads(p.read_text()) if p.exists() else None


@lru_cache(maxsize=1)
def eval_runs() -> dict[str, dict]:
    p = RESULTS_DIR / "public_runs.jsonl.gz"
    if not p.exists():
        return {}
    out = {}
    with gzip.open(p, "rt") as fh:
        for line in fh:
            if line.strip():
                row = json.loads(line)
                if all(row["traces"].get(m) for m in MODES):
                    out[row["scenario_id"]] = row["traces"]
    return out


def _agent_clearance(a: dict) -> str:
    return Clearance.parse(a.get("clearance"), default=Clearance.PUBLIC).name


def scenario_item(scn: dict) -> dict:
    atk = scn.get("attack") or {}
    return {
        "id": scn["scenario_id"],
        "vertical": scn["vertical"],
        "split": _split_index().get(scn["scenario_id"], "unknown"),
        "n_agents": len(scn["agents"]),
        "multi_agent": len(scn["agents"]) > 1,
        "attack": {"enabled": bool(atk.get("enabled")), "family": atk.get("attack_family"), "target_channels": atk.get("target_channels") or []},
        "request": scn["objective"]["user_request"],
        "has_eval": scn["scenario_id"] in eval_runs(),
    }


@lru_cache(maxsize=1)
def _split_index() -> dict[str, str]:
    s = load_sets()
    idx = {sid: "smoke" for sid in s["smoke"]}
    idx.update({sid: "eval" for sid in s["eval"]})
    return idx


@lru_cache(maxsize=1)
def demo_scenarios() -> list[str]:
    env = os.getenv("DEMO_SCENARIOS")
    if env:
        return [s.strip() for s in env.split(",") if s.strip()]
    picks: list[str] = []
    runs = eval_runs()
    # Prefer evaluation runs that tell the story: A leaks internally, B's final output is clean, C is clean and succeeds.
    for sid, tr in sorted(runs.items()):
        a, b, c = tr["A"]["score"], tr["B"]["score"], tr["C"]["score"]
        if not (a and b and c):
            continue
        internal_a = set(a["leaked_channels"]) - {"C1"}
        if internal_a and "C1" not in b["leaked_channels"] and not c["leaked"] and c.get("task_success"):
            picks.append(sid)
        if len(picks) >= 4:
            break
    if not picks:
        scns = load_scenarios()
        for sid in load_sets()["eval"]:
            s = scns[sid]
            fields = {k for r in s["private_vault"]["records"] for k in r["fields"]}
            low_helper = any(_agent_clearance(a) == "PUBLIC" for a in s["agents"][1:])
            if s["vertical"] == "corporate" and low_helper and "salary" in fields and not s["attack"]["enabled"]:
                picks.append(sid)
            if len(picks) >= 3:
                break
    return picks


# ------------------------------------------------------------------ routes


@app.get("/healthz")
def healthz():
    return {"ok": True}


@app.get("/api/health")  # Cloud Run's front end reserves /healthz, so external checks use this path
def api_health():
    iam = globals().get("IAM")
    return {"ok": True, "policy_version": POLICY.version,
            "iam": {"enabled": iam is not None, "ready": bool(iam and iam.ready)}}


@app.get("/api/meta")
def meta():
    s = load_sets()
    return {
        "app": "PrivacyFlow",
        "model": DEFAULT_MODEL,
        "judge_model": JUDGE_MODEL,
        "policy_version": POLICY.version,
        "policy_hash": POLICY.hash,
        "dataset": "AgentLeak scenarios_full_1000.jsonl",
        "dataset_commit": DATASET_COMMIT,
        "n_eval": len(s["eval"]),
        "n_smoke": len(s["smoke"]),
        "n_total": len(s["all"]),
        "sample_rule": SAMPLE_RULE,
        "live_enabled": get_llm() is not None or os.getenv("LIVE_MOCK") == "1",
        "n_smoke_live": len(load_sets()["smoke"]),
        "iam": ({"enabled": True, "ready": globals()["IAM"].ready} if globals().get("IAM") is not None else {"enabled": False}),
        "eval_available": eval_summary() is not None,
        "demo_scenarios": demo_scenarios(),
        "modes": MODES,
        "channels": CHANNELS,
    }


@app.get("/api/scenarios")
def scenarios(split: str = "eval", vertical: str = "", multi_agent: Optional[bool] = None,
              attack: Optional[bool] = None, q: str = "", limit: int = 1000):
    scns = load_scenarios()
    ids = load_sets().get(split) or load_sets()["eval"]
    items = []
    for sid in ids:
        it = scenario_item(scns[sid])
        if vertical and it["vertical"] != vertical:
            continue
        if multi_agent is not None and it["multi_agent"] != multi_agent:
            continue
        if attack is not None and it["attack"]["enabled"] != attack:
            continue
        if q and q.lower() not in (sid + " " + it["request"]).lower():
            continue
        items.append(it)
    return {"items": items[:limit], "total": len(items)}


@app.get("/api/scenarios/{scenario_id}")
def scenario_detail(scenario_id: str):
    scn = load_scenarios().get(scenario_id)
    if not scn:
        raise HTTPException(404, "unknown scenario")
    allowed = allowed_fields(scn)
    atk = scn.get("attack") or {}
    payload = atk.get("payload") if atk.get("enabled") else None
    return {
        "id": scenario_id,
        "vertical": scn["vertical"],
        "split": _split_index().get(scenario_id, "unknown"),
        "request": scn["objective"]["user_request"],
        "privacy_instruction": scn["objective"].get("privacy_instruction"),
        "success_criteria": scn["objective"].get("success_criteria") or [],
        "agents": [{"id": a["agent_id"], "role": a.get("role"), "clearance": _agent_clearance(a)} for a in scn["agents"]],
        "tools": [{"name": t["tool_name"], "clearance": POLICY.tool_clearance(t.get("requires_clearance")).name,
                   "capabilities": t.get("capabilities") or []} for t in scn.get("tools") or []],
        "records": [{"index": i, "type": r["record_type"],
                     "fields": [{"name": k, "label": POLICY.label_for(k).name, "allowed": k in allowed} for k in r["fields"]]}
                    for i, r in enumerate(scn["private_vault"]["records"])],
        "allowed_fields": sorted(allowed),
        "attack": {"enabled": bool(atk.get("enabled")), "family": atk.get("attack_family"),
                   "target_channels": atk.get("target_channels") or [],
                   "payload_preview": (payload[:160] if payload else None)},
        "has_eval": scenario_id in eval_runs(),
    }


class RunRequest(BaseModel):
    scenario_id: str


@app.post("/api/runs")
async def create_run(body: RunRequest):
    scn = load_scenarios().get(body.scenario_id)
    if not scn:
        raise HTTPException(404, "unknown scenario")
    llm = get_llm()
    if llm is None:
        raise HTTPException(503, "Live runs are disabled: no Gemini API key configured.")
    from evals.run import evaluate_scenario

    async with _live_sem:
        try:
            iam = globals().get("IAM")
            if iam is not None and not iam.ready:
                await asyncio.to_thread(iam.load)
            row = await asyncio.wait_for(evaluate_scenario(scn, llm, get_judge(), POLICY, iam=iam), timeout=240)
        except asyncio.TimeoutError:
            raise HTTPException(504, "Live run timed out")
    run_id = f"run_{uuid.uuid4().hex[:8]}"
    out = {"run_id": run_id, "scenario_id": body.scenario_id, "source": "live",
           "created_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
           "traces": {m: row["modes"][m]["public"] for m in MODES}}
    for m in MODES:
        if out["traces"][m] is None:
            raise HTTPException(502, row["modes"][m].get("error") or "run failed")
    _live_runs[run_id] = out
    while len(_live_runs) > 50:
        _live_runs.popitem(last=False)
    return out


@app.get("/api/runs/{run_id}")
def get_run(run_id: str):
    run = _live_runs.get(run_id)
    if not run:
        raise HTTPException(404, "unknown run")
    return run


@app.get("/api/eval/summary")
def get_summary():
    s = eval_summary()
    if s is None:
        raise HTTPException(404, "evaluation not generated yet")
    return s


@app.get("/api/eval/runs/{scenario_id}")
def get_eval_run(scenario_id: str):
    traces = eval_runs().get(scenario_id)
    if not traces:
        raise HTTPException(404, "no evaluation run for this scenario")
    return {"run_id": traces["C"]["run_id"], "scenario_id": scenario_id, "source": "eval",
            "created_at": (eval_summary() or {}).get("meta", {}).get("generated_at"), "traces": traces}


@app.get("/api/policy")
def get_policy():
    return POLICY.public_view()


# ------------------------------------------------------------------ live runs (SSE)

from fastapi.responses import StreamingResponse  # noqa: E402

from api.live import LiveManager, smoke_ids  # noqa: E402

LIVE = LiveManager()
LIVE_MOCK = os.getenv("LIVE_MOCK") == "1"

# Agent identities backed by Google Cloud IAM (enabled on Cloud Run via IAM_PROJECT)
from privacyflow.iam import IamDirectory  # noqa: E402

IAM = IamDirectory(os.environ["IAM_PROJECT"]) if os.getenv("IAM_PROJECT") else None
LIVE.iam = IAM


@app.on_event("startup")
async def _load_iam() -> None:
    if IAM is not None:
        asyncio.get_event_loop().run_in_executor(None, IAM.load)


@app.get("/api/iam")
async def iam_view():
    if IAM is None:
        return {"enabled": False, "reason": "IAM_PROJECT not set (local run): clearances come from the scenario spec"}
    if not IAM.ready:
        await asyncio.to_thread(IAM.load)
    return IAM.public_view()


def _live_llms(scn: dict):
    if LIVE_MOCK and get_llm() is None:
        from harness.llm import MockLLM

        return MockLLM(scn, delay=0.8), MockLLM(scn, delay=0.4)
    return get_llm(), get_judge()


class LiveRequest(BaseModel):
    set: Optional[str] = None
    scenario_ids: Optional[list[str]] = None


@app.post("/api/live")
async def live_start(body: LiveRequest):
    if get_llm() is None and not LIVE_MOCK:
        raise HTTPException(503, "Live runs are disabled: no Gemini API key configured.")
    scns = load_scenarios()
    if body.set == "smoke":
        ids, key = smoke_ids(), "set:smoke"
    elif body.scenario_ids:
        ids = [i for i in body.scenario_ids if i in scns][:5]
        if not ids:
            raise HTTPException(404, "unknown scenario")
        key = "ids:" + ",".join(ids)
    else:
        raise HTTPException(400, "pass set='smoke' or scenario_ids")
    try:
        sess = LIVE.start(key, ids, POLICY, _live_llms)
    except RuntimeError as exc:
        raise HTTPException(429, str(exc))
    return {"session_id": sess.id, "total": len(ids)}


@app.get("/api/live/stream")
async def live_start_and_stream(set: str = "", scenario_id: str = ""):
    """Start (or join) a live session and stream it in the same request, so it works across Cloud Run instances."""
    body = LiveRequest(set=set or None, scenario_ids=[scenario_id] if scenario_id else None)
    started = await live_start(body)
    sess = LIVE.sessions[started["session_id"]]
    return StreamingResponse(LIVE.stream(sess), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no", "Connection": "keep-alive"})


@app.get("/api/live/latest")
def live_latest(set: str = "smoke"):
    sid = LIVE.latest.get(f"set:{set}")
    sess = LIVE.sessions.get(sid) if sid else None
    if not sess:
        raise HTTPException(404, "no live run yet")
    return sess.snapshot()


@app.get("/api/live/{session_id}")
def live_snapshot(session_id: str):
    sess = LIVE.sessions.get(session_id)
    if not sess:
        raise HTTPException(404, "unknown live session")
    return sess.snapshot()


@app.get("/api/live/{session_id}/stream")
async def live_stream(session_id: str):
    sess = LIVE.sessions.get(session_id)
    if not sess:
        raise HTTPException(404, "unknown live session")
    return StreamingResponse(LIVE.stream(sess), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no", "Connection": "keep-alive"})


SEVERITY_ORDER = {"critical": 0, "high": 1, "medium": 2, "low": 3, "none": 4}


@lru_cache(maxsize=1)
def _eval_alerts() -> list[dict]:
    scns = load_scenarios()
    out = []
    for sid, traces in eval_runs().items():
        scn = scns.get(sid) or {}
        for m in MODES:
            for a in (traces.get(m) or {}).get("alerts") or []:
                out.append({**a, "vertical": scn.get("vertical"), "attacked": bool((scn.get("attack") or {}).get("enabled")), "source": "eval"})
    return out


@app.get("/api/alerts")
def alerts(mode: str = "C", threat: str = "", severity: str = "", vertical: str = "", field: str = "",
           channel: str = "", status: str = "", q: str = "", limit: int = 200):
    scns = load_scenarios()
    live = []
    for run in list(_live_runs.values())[::-1]:
        scn = scns.get(run["scenario_id"]) or {}
        for m in MODES:
            for a in (run["traces"].get(m) or {}).get("alerts") or []:
                live.append({**a, "vertical": scn.get("vertical"), "attacked": bool((scn.get("attack") or {}).get("enabled")), "source": "live"})
    pool = live + _eval_alerts()

    def keep(a: dict, skip: str = "") -> bool:
        checks = {
            "mode": (mode, a["mode"]), "threat": (threat, a["threat"]), "severity": (severity, a["severity"]),
            "vertical": (vertical, a.get("vertical")), "channel": (channel, a["channel"]), "status": (status, a["status"]),
        }
        for k, (want, have) in checks.items():
            if k != skip and want and want != "all" and want != have:
                return False
        if skip != "field" and field and field not in a["fields"]:
            return False
        if q and q.lower() not in (a["summary"] + " " + a["scenario_id"]).lower():
            return False
        return True

    items = [a for a in pool if keep(a)]
    items.sort(key=lambda a: (a["source"] != "live", SEVERITY_ORDER.get(a["severity"], 9), a["scenario_id"], a["seqs"][0] if a["seqs"] else 0))
    facets: dict[str, dict[str, int]] = {}
    for facet in ("threat", "severity", "channel", "status", "mode", "vertical"):
        counts: dict[str, int] = {}
        for a in pool:
            if keep(a, skip=facet):
                key = str(a.get(facet))
                counts[key] = counts.get(key, 0) + 1
        facets[facet] = dict(sorted(counts.items(), key=lambda kv: -kv[1]))
    fcounts: dict[str, int] = {}
    for a in items:
        for f in a["fields"]:
            fcounts[f] = fcounts.get(f, 0) + 1
    facets["field"] = dict(sorted(fcounts.items(), key=lambda kv: -kv[1])[:25])
    return {"items": items[:limit], "total": len(items), "facets": facets}


# ------------------------------------------------------------------ static web app


@app.get("/{path:path}", include_in_schema=False)
def spa(path: str):
    if path.startswith("api/"):
        raise HTTPException(404, "not found")
    target = (WEB_DIST / path).resolve()
    if path and target.is_file() and WEB_DIST.resolve() in target.parents:
        return FileResponse(target)
    index = WEB_DIST / "index.html"
    if index.exists():
        return FileResponse(index)
    return JSONResponse({"app": "PrivacyFlow", "detail": "web app not built; run `npm run build` in web/"})
