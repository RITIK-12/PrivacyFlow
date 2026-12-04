# PrivacyFlow 2-hour build plan

Scope: AgentLeak dataset only (200 dev / 800 held-out, stratified by vertical, seed 42). Three modes on identical scenarios:
A unprotected, B output-only (enforce C1 only), C PrivacyFlow (enforce C1–C7). One FastAPI + React container on Cloud Run,
Gemini via an AI Studio key, Terraform + GitHub Actions for deployment.

## Runtime flow (one scenario)
1. Lead agent (A1, RESTRICTED) sees the vault, plans: log note (C6), tool call (C3 → mock tool → C4), memory note (C5), artifact (C7), messages to helpers (C2).
2. Helpers (A2/A3) read their inbox and shared memory (C5 read), write a log note (C6), an artifact (C7) and reply to the lead (C2).
3. Lead writes the final answer to the user (C1).
Every boundary passes through a PEP: detect (vault-value fingerprints + regex) → policy (clearance ceiling) → allow / redact / block.
The lead's planning call is shared across modes for pairing; mode B reuses mode A's path and only enforces C1.

## Evaluation
Deterministic per-record leak scoring on delivered payloads (AgentLeak's exact-match definition, per record), plus one blinded
Gemini judge call per run for task success and semantic leaks. Paired bootstrap 95% CIs over scenarios.

## Layout
privacyflow/ (SDK) · harness/ · evals/ · api/ · web/ · policies/ · data/agentleak/ · infra/terraform/ · .github/workflows/
Contracts: privacyflow/models.py and docs/API.md.
