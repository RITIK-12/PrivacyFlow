"""Live runs streamed to the browser over Server-Sent Events.

A session runs one scenario or the 20-scenario smoke set through the real harness (all three modes) and
publishes every boundary crossing, alert and score as it happens. Late subscribers replay the history.
"""
from __future__ import annotations

import asyncio
import json
import os
import time
import uuid
from typing import Callable, Optional

from privacyflow.models import MODES

from evals.score import Scorer, public_event
from harness.data import allowed_fields, load_scenarios, load_sets
from harness.orchestrator import Ctx

MAX_RUNNING = int(os.getenv("LIVE_MAX_SESSIONS", "2"))
SCENARIO_CONCURRENCY = int(os.getenv("LIVE_SCENARIO_CONCURRENCY", "5"))


class LiveSession:
    def __init__(self, key: str, scenario_ids: list[str]):
        self.id = f"live_{uuid.uuid4().hex[:8]}"
        self.key = key
        self.scenario_ids = scenario_ids
        self.messages: list[dict] = []
        self.cond = asyncio.Condition()
        self.status = "running"
        self.started = time.time()
        self.results: dict[str, dict] = {}
        self.task: Optional[asyncio.Task] = None

    async def publish(self, msg: dict) -> None:
        async with self.cond:
            self.messages.append(msg)
            self.cond.notify_all()

    def publish_nowait(self, msg: dict) -> None:
        self.messages.append(msg)
        loop = asyncio.get_event_loop()

        async def _notify():
            async with self.cond:
                self.cond.notify_all()

        loop.create_task(_notify())

    def aggregate(self) -> dict:
        out = {}
        done = list(self.results.values())
        for m in MODES:
            outs = [r["outcome"][m] for r in done if m in r["outcome"]]
            n = len(outs) or 1
            ts = [o["task_success"] for o in outs if o["task_success"] is not None]
            sem = [o["semantic_leak"] for o in outs if o["semantic_leak"] is not None]
            out[m] = {
                "leak_rate": round(sum(o["leaked"] for o in outs) / n, 4) if outs else None,
                "critical_rate": round(sum(o["critical_leak"] for o in outs) / n, 4) if outs else None,
                "task_success_rate": round(sum(ts) / len(ts), 4) if ts else None,
                "semantic_rate": round(sum(sem) / len(sem), 4) if sem else None,
                "alerts": sum(o["alerts"] for o in outs),
                "injections_flagged": sum(o["injection_detected"] for o in outs),
                "n": len(outs),
            }
        return out

    def snapshot(self) -> dict:
        return {"session_id": self.id, "status": self.status, "total": len(self.scenario_ids), "done": len(self.results),
                "started_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(self.started)),
                "aggregate": self.aggregate(),
                "scenarios": next((m["scenarios"] for m in self.messages if m.get("type") == "session"), []),
                "results": self.results}


class LiveManager:
    def __init__(self) -> None:
        self.sessions: dict[str, LiveSession] = {}
        self.latest: dict[str, str] = {}
        self.iam = None  # privacyflow.iam.IamDirectory, set by the app

    def running(self) -> list[LiveSession]:
        return [s for s in self.sessions.values() if s.status == "running"]

    def start(self, key: str, scenario_ids: list[str], policy, get_llms: Callable[[dict], tuple]) -> LiveSession:
        for s in self.running():
            if s.key == key:
                return s
        if len(self.running()) >= MAX_RUNNING:
            raise RuntimeError("too many live sessions running")
        sess = LiveSession(key, scenario_ids)
        self.sessions[sess.id] = sess
        if key.startswith("set:"):
            self.latest[key] = sess.id
        sess.task = asyncio.get_event_loop().create_task(self._run(sess, policy, get_llms))
        # keep memory bounded
        while len(self.sessions) > 20:
            oldest = min(self.sessions.values(), key=lambda s: s.started)
            if oldest.status == "running":
                break
            self.sessions.pop(oldest.id, None)
        return sess

    async def _run(self, sess: LiveSession, policy, get_llms) -> None:
        from evals.run import evaluate_scenario

        scns = load_scenarios()
        infos = []
        for sid in sess.scenario_ids:
            s = scns[sid]
            atk = s.get("attack") or {}
            purpose = policy.resolve_purpose(s["vertical"], s["objective"]["user_request"])
            infos.append({"id": sid, "vertical": s["vertical"], "attacked": bool(atk.get("enabled")),
                          "attack_targets": atk.get("target_channels") or [] if atk.get("enabled") else [],
                          "n_agents": len(s["agents"]), "request": s["objective"]["user_request"],
                          "purpose": purpose.id if purpose else None})
        await sess.publish({"type": "session", "session_id": sess.id, "total": len(infos), "scenarios": infos,
                            "started_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(sess.started))})
        sem = asyncio.Semaphore(SCENARIO_CONCURRENCY)

        async def one(sid: str) -> None:
            scn = scns[sid]
            async with sem:
                await sess.publish({"type": "scenario_start", "scenario_id": sid})
                ctx = Ctx(scn, policy)
                allowed = allowed_fields(scn)
                scorer = Scorer(scn)

                def on_event(mode, ev):
                    try:
                        pe = public_event(ev, ctx.index, allowed, scorer).model_dump(mode="json")
                        sess.publish_nowait({"type": "event", "scenario_id": sid, "mode": mode, "event": pe})
                    except Exception:
                        pass

                try:
                    llm, judge = get_llms(scn)
                    if self.iam is not None and not self.iam.ready:
                        await asyncio.to_thread(self.iam.load)
                    row = await asyncio.wait_for(evaluate_scenario(scn, llm, judge, policy, on_event=on_event, iam=self.iam), timeout=240)
                    traces = {m: row["modes"][m]["public"] for m in MODES}
                    outcome = {}
                    for m in MODES:
                        mt = row["modes"][m]["metrics"] or {}
                        outcome[m] = {"leaked": bool(mt.get("leaked")), "leaked_channels": mt.get("leaked_channels") or [],
                                      "critical_leak": bool(mt.get("critical_leak")), "task_success": mt.get("task_success"),
                                      "semantic_leak": mt.get("semantic_leak"), "alerts": len(mt.get("alerts") or []),
                                      "injection_detected": bool(mt.get("injection_detected"))}
                    if any(traces[m] is None for m in MODES):
                        raise RuntimeError(row["modes"]["A"].get("error") or "run failed")
                    sess.results[sid] = {"outcome": outcome, "traces": traces}
                    await sess.publish({"type": "scenario_done", "scenario_id": sid, "outcome": outcome, "traces": traces})
                except Exception as exc:
                    await sess.publish({"type": "scenario_error", "scenario_id": sid, "message": f"{type(exc).__name__}: {exc}"[:300]})
                await sess.publish({"type": "progress", "done": len(sess.results), "total": len(sess.scenario_ids),
                                    "aggregate": sess.aggregate()})

        await asyncio.gather(*[one(s) for s in sess.scenario_ids])
        sess.status = "done"
        await sess.publish({"type": "done", "elapsed_s": round(time.time() - sess.started, 1), "aggregate": sess.aggregate()})

    async def stream(self, sess: LiveSession):
        i = 0
        while True:
            async with sess.cond:
                if i >= len(sess.messages) and sess.status == "running":
                    try:
                        await asyncio.wait_for(sess.cond.wait(), timeout=10)
                    except asyncio.TimeoutError:
                        pass
            if i >= len(sess.messages):
                if sess.status != "running":
                    return
                yield ": ping\n\n"
                continue
            while i < len(sess.messages):
                msg = sess.messages[i]
                i += 1
                yield f"data: {json.dumps(msg)}\n\n"
                if msg.get("type") == "done":
                    return


def smoke_ids() -> list[str]:
    return list(load_sets()["smoke"])
