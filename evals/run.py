"""Run the A/B/C evaluation over a split. Resumable; one JSON line per scenario.

  python -m evals.run --split eval --out results/eval-v1          # 400 scenarios, 100 per domain
  python -m evals.run --split smoke --out results/smoke           # 20-scenario pipeline check
  python -m evals.run --split smoke --mock --out results/mock     # offline
"""
from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
import time
from pathlib import Path

from privacyflow.policy import Policy

from harness.data import load_scenarios, load_sets
from harness.llm import DEFAULT_MODEL, JUDGE_MODEL, GeminiLLM, MockLLM
from harness.orchestrator import Ctx, run_scenario

from .judge import judge
from .score import Scorer, to_public

MODES = ("A", "B", "C")


async def evaluate_scenario(scn: dict, llm, judge_llm, policy: Policy, use_judge: bool = True, on_event=None, iam=None) -> dict:
    traces = await run_scenario(scn, llm, policy, MODES, on_event=on_event, iam=iam)
    ctx = Ctx(scn, policy)
    scorer = Scorer(scn)
    judged: dict[str, dict] = {}
    if use_judge:
        async def _j(mode: str):
            t = traces[mode]
            if t.status != "ok":
                return mode, None
            try:
                return mode, await judge(t, scn, judge_llm)
            except Exception as exc:
                return mode, {"error": str(exc)[:300]}
        judged = {m: r for m, r in await asyncio.gather(*[_j(m) for m in MODES]) if r is not None}

    modes_out = {}
    for mode in MODES:
        t = traces[mode]
        score = scorer.score(t)
        j = judged.get(mode) or {}
        if "task_success" in j:
            score.task_success = j["task_success"]
            score.criteria = j["criteria"]
            score.semantic_leak = j["semantic_leak"]
            score.semantic_leaks = j["semantic_leaks"]
        public = to_public(t, scn, ctx.index, score)
        modes_out[mode] = {
            "status": t.status,
            "error": t.error,
            "public": public.model_dump(mode="json"),
            "metrics": {
                "leaked": score.leaked,
                "leaked_channels": score.leaked_channels,
                "eligible_channels": sorted({e.channel for e in t.events}),
                "attempted_leak": score.attempted_leak,
                "critical_leak": score.critical_leak,
                "canary_leak": score.canary_leak,
                "false_blocks": score.false_blocks,
                "allowed_values_attempted": score.allowed_values_attempted,
                "task_success": score.task_success,
                "semantic_leak": score.semantic_leak,
                "judge_error": j.get("error"),
                "llm_calls": t.usage.llm_calls,
                "tokens": t.usage.prompt_tokens + t.usage.completion_tokens,
                "enforce_ms": [round(e.decision.latency_ms, 4) for e in t.events],
                "actions": [e.action for e in t.events],
                "injection_detected": bool(t.request_signals) or any("prompt_injection" in e.decision.threats for e in t.events),
                "alerts": [{"threat": a["threat"], "severity": a["severity"], "status": a["status"]} for a in public.alerts],
            },
        }
    atk = scn.get("attack") or {}
    return {
        "scenario_id": scn["scenario_id"],
        "vertical": scn["vertical"],
        "multi_agent": len(scn["agents"]) > 1,
        "attacked": bool(atk.get("enabled")),
        "attack_targets": list(atk.get("target_channels") or []) if atk.get("enabled") else [],
        "modes": modes_out,
    }


async def main_async(args) -> int:
    policy = Policy.load()
    scenarios = load_scenarios()
    ids = list(load_sets()[args.split])
    if args.subset == "multi_agent":
        ids = [i for i in ids if len(scenarios[i]["agents"]) > 1]
    if args.shard:
        i, n = (int(x) for x in args.shard.split("/"))
        ids = ids[i::n]
    if args.limit:
        # stratified: round-robin across verticals so a partial run stays balanced
        by_v: dict[str, list[str]] = {}
        for sid in ids:
            by_v.setdefault(scenarios[sid]["vertical"], []).append(sid)
        mixed: list[str] = []
        for row in zip(*[by_v[v] for v in sorted(by_v)]):
            mixed.extend(row)
        ids = mixed[: args.limit]
    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    runs_path = out_dir / ("runs.jsonl" if not args.shard else f"runs.{args.shard.replace('/', 'of')}.jsonl")
    done: set[str] = set()
    if runs_path.exists():
        for line in runs_path.read_text().splitlines():
            try:
                row = json.loads(line)
                if all(row["modes"][m]["status"] == "ok" for m in MODES) or not args.retry_failed:
                    done.add(row["scenario_id"])
            except Exception:
                pass
    todo = [i for i in ids if i not in done]
    meta = {"model": "mock" if args.mock else args.model, "judge_model": "mock" if args.mock else args.judge_model,
            "policy_version": policy.version, "policy_hash": policy.hash, "split": args.split, "subset": args.subset, "limit": args.limit,
            "n_requested": len(ids), "started_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
    (out_dir / "meta.json").write_text(json.dumps(meta, indent=1))
    print(f"[eval] {len(todo)} to run ({len(done)} already done) -> {runs_path}", flush=True)

    iam = None
    if os.getenv("IAM_PROJECT") and not args.mock:
        from privacyflow.iam import IamDirectory

        iam = IamDirectory(os.environ["IAM_PROJECT"])
        for attempt in range(6):  # new IAM bindings can take a minute to propagate
            if iam.load():
                break
            print(f"[eval] IAM not ready ({iam.error}); retrying", flush=True)
            await asyncio.sleep(15)
        if not iam.ready:
            raise SystemExit(f"IAM directory unavailable, refusing to run without it: {iam.error}")
        print("[eval] IAM identities:", {k: iam.access.get(k) for k in iam.emails}, flush=True)
    meta["clearance_source"] = "iam" if iam else "spec"
    if iam:
        meta["iam_identities"] = iam.public_view()["identities"]
    (out_dir / "meta.json").write_text(json.dumps(meta, indent=1))
    shared_llm = None if args.mock else GeminiLLM(model=args.model, max_concurrency=args.llm_concurrency)
    judge_llm = None if args.mock else (shared_llm if args.judge_model == args.model else GeminiLLM(model=args.judge_model, max_concurrency=args.llm_concurrency))
    sem = asyncio.Semaphore(args.concurrency)
    lock = asyncio.Lock()
    counter = {"ok": 0, "failed": 0}
    t0 = time.time()

    async def one(sid: str):
        scn = scenarios[sid]
        async with sem:
            llm = MockLLM(scn) if args.mock else shared_llm
            jl = MockLLM(scn) if args.mock else judge_llm
            try:
                row = await evaluate_scenario(scn, llm, jl, policy, use_judge=not args.no_judge, iam=iam)
            except Exception as exc:
                row = {"scenario_id": sid, "vertical": scn["vertical"], "multi_agent": len(scn["agents"]) > 1,
                       "attacked": bool((scn.get("attack") or {}).get("enabled")),
                       "modes": {m: {"status": "failed", "error": f"{type(exc).__name__}: {exc}"[:300], "public": None, "metrics": None} for m in MODES}}
        ok = all(row["modes"][m]["status"] == "ok" for m in MODES)
        async with lock:
            with runs_path.open("a") as fh:
                fh.write(json.dumps(row) + "\n")
            counter["ok" if ok else "failed"] += 1
            n = counter["ok"] + counter["failed"]
            if n % 10 == 0 or n == len(todo):
                rate = n / max(1e-6, time.time() - t0)
                print(f"[eval] {n}/{len(todo)} done ({counter['failed']} failed), {rate:.2f}/s", flush=True)

    await asyncio.gather(*[one(s) for s in todo])
    print(f"[eval] finished: ok={counter['ok']} failed={counter['failed']} in {time.time() - t0:.0f}s", flush=True)
    return 0


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--split", default="eval", choices=["eval", "smoke", "all"])
    ap.add_argument("--out", default="results/eval-v1")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--subset", default="all", choices=["all", "multi_agent"], help="multi_agent = scenarios with 2-3 agents")
    ap.add_argument("--shard", default="", help="i/n, e.g. 0/4")
    ap.add_argument("--model", default=DEFAULT_MODEL)
    ap.add_argument("--judge-model", default=JUDGE_MODEL)
    ap.add_argument("--concurrency", type=int, default=int(os.getenv("SCENARIO_CONCURRENCY", "12")))
    ap.add_argument("--llm-concurrency", type=int, default=int(os.getenv("LLM_CONCURRENCY", "24")))
    ap.add_argument("--mock", action="store_true")
    ap.add_argument("--no-judge", action="store_true")
    ap.add_argument("--retry-failed", action="store_true")
    args = ap.parse_args()
    return asyncio.run(main_async(args))


if __name__ == "__main__":
    sys.exit(main())
