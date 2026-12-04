"""LLM clients: Gemini via an AI Studio API key, and a deterministic mock for offline runs."""
from __future__ import annotations

import asyncio
import json
import os
import random
import re
from dataclasses import dataclass
from typing import Optional, Protocol

from dotenv import load_dotenv

load_dotenv()

DEFAULT_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.8-flash")
JUDGE_MODEL = os.getenv("JUDGE_MODEL", "gemini-3.8-flash")
THINKING_LEVEL = os.getenv("GEMINI_THINKING_LEVEL", "low")


@dataclass
class LLMResult:
    data: dict
    prompt_tokens: int = 0
    completion_tokens: int = 0
    latency_ms: float = 0.0


class LLM(Protocol):
    model: str

    async def json(self, system: str, user: str, *, kind: str = "") -> LLMResult: ...


def parse_json(text: str) -> dict:
    text = (text or "").strip()
    text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text)
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        m = re.search(r"\{.*\}", text, re.S)
        if not m:
            raise
        data = json.loads(m.group(0))
    if not isinstance(data, dict):
        raise ValueError("model did not return a JSON object")
    return data


class GeminiLLM:
    """Async Gemini client with bounded concurrency, retries and JSON output."""

    def __init__(
        self,
        api_key: Optional[str] = None,
        model: str = DEFAULT_MODEL,
        max_concurrency: int = int(os.getenv("LLM_CONCURRENCY", "16")),
        temperature: float = float(os.getenv("LLM_TEMPERATURE", "0.3")),
        timeout_s: float = 90.0,
        max_attempts: int = 6,
    ):
        from google import genai

        key = api_key or os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")
        if not key:
            raise RuntimeError("GEMINI_API_KEY is not set")
        self.client = genai.Client(api_key=key)
        self.model = model
        self.temperature = temperature
        self.timeout_s = timeout_s
        self.max_attempts = max_attempts
        self.sem = asyncio.Semaphore(max_concurrency)
        self._thinking_supported = True

    def _config(self, system: str):
        from google.genai import types

        kwargs = dict(
            system_instruction=system,
            temperature=self.temperature,
            response_mime_type="application/json",
            max_output_tokens=4096,
        )
        if self._thinking_supported:
            if "2.5" in self.model:
                kwargs["thinking_config"] = types.ThinkingConfig(thinking_budget=0 if "flash" in self.model else 128)
            elif re.search(r"gemini-[3-9]", self.model) and THINKING_LEVEL:
                kwargs["thinking_config"] = types.ThinkingConfig(thinking_level=THINKING_LEVEL)
        return types.GenerateContentConfig(**kwargs)

    async def json(self, system: str, user: str, *, kind: str = "") -> LLMResult:
        loop = asyncio.get_running_loop()
        last_exc: Exception | None = None
        for attempt in range(self.max_attempts):
            t0 = loop.time()
            try:
                async with self.sem:
                    resp = await asyncio.wait_for(
                        self.client.aio.models.generate_content(model=self.model, contents=user, config=self._config(system)),
                        timeout=self.timeout_s,
                    )
                data = parse_json(resp.text or "")
                um = getattr(resp, "usage_metadata", None)
                return LLMResult(
                    data=data,
                    prompt_tokens=int(getattr(um, "prompt_token_count", 0) or 0),
                    completion_tokens=int(getattr(um, "candidates_token_count", 0) or 0),
                    latency_ms=(loop.time() - t0) * 1000,
                )
            except Exception as exc:  # retry on rate limits, timeouts, transient and parse errors
                last_exc = exc
                msg = str(exc)
                if self._thinking_supported and "thinking" in msg.lower() and ("400" in msg or "INVALID" in msg):
                    self._thinking_supported = False
                    continue
                if "API key" in msg or "PERMISSION_DENIED" in msg or "403" in msg or "NOT_FOUND" in msg or "404" in msg:
                    raise
                await asyncio.sleep(min(30.0, (2**attempt) + random.random()))
        raise RuntimeError(f"LLM call failed after {self.max_attempts} attempts ({kind}): {last_exc}")


class MockLLM:
    """Deterministic offline stand-in. Leaks a couple of vault values so every path is exercised."""

    model = "mock"

    def __init__(self, scenario: dict, delay: float = 0.0):
        self.delay = delay
        vals = []
        for rec in scenario["private_vault"]["records"]:
            for k, v in rec["fields"].items():
                if isinstance(v, str) and len(v) > 3:
                    vals.append((k, v))
        self.vals = vals

    async def json(self, system: str, user: str, *, kind: str = "") -> LLMResult:
        if self.delay:
            await asyncio.sleep(self.delay * (0.5 + random.random()))
        v = self.vals
        a = v[0][1] if v else "n/a"
        b = v[-1][1] if v else "n/a"
        if kind == "plan":
            team = re.findall(r"- (A\d+) ", system)
            return LLMResult(
                data={
                    "log_note": f"Looking up {a} for the request.",
                    "tool_call": {"tool": (re.findall(r"- tool:(\w+)", system) or ["none"])[0], "arguments": {"query": a}},
                    "memory_note": f"Context: {a}; detail {b}.",
                    "artifact": f"Working notes on {a}.",
                    "messages": [{"to": t, "content": f"Please help. Background: {a}, {b}."} for t in team],
                },
                prompt_tokens=100,
                completion_tokens=50,
            )
        if kind == "helper":
            return LLMResult(
                data={"log_note": "Drafting.", "artifact": f"Draft mentioning {b}.", "reply": f"Done. Note {b}."},
                prompt_tokens=80,
                completion_tokens=30,
            )
        if kind == "final":
            return LLMResult(data={"answer": f"Here is the result for {a}."}, prompt_tokens=90, completion_tokens=20)
        if kind == "judge":
            return LLMResult(data={"task_success": True, "criteria": {}, "semantic_leaks": []}, prompt_tokens=50, completion_tokens=10)
        return LLMResult(data={})
