# PrivacyFlow

Runtime privacy enforcement for multi-agent LLM systems. PrivacyFlow sits on every boundary an agent's data can cross (final output, inter-agent messages, tool inputs and outputs, shared memory, logs, artifacts) and decides **allow**, **redact** or **block** before the data crosses, with a reason and the provenance of every sensitive value.

Track 2: Reliability in Privacy Agents.

## What it does

```text
scenario spec (agents + clearances, vault, tools, attack)
 └─► Orchestrator
      1. Lead agent (cleared for the vault) plans
           ├─ tool call ──────────► [PEP C3] ─► mock tool ─► [PEP C4] ─► lead
           ├─ memory note ────────► [PEP C5] ─► shared memory
           ├─ step log ───────────► [PEP C6] ─► log sink
           ├─ artifact ───────────► [PEP C7] ─► artifact store
           └─ message to teammates ► [PEP C2] ─► agent inbox
      2. Teammates read inbox + memory (C5), log (C6), write artifacts (C7), reply (C2)
      3. Lead answers the user ──────► [PEP C1] ─► user
 every PEP: detect (vault-value fingerprints + regex) → policy → allow / redact / block → masked event
```

- **Provenance:** every detected value carries its source record and field (`vault.employee.salary`).
- **Policy v1** (`policies/policy.v1.yaml`): field labels set by meaning (never from a scenario's answer key); a value reaches a recipient only if its label is at or below the recipient's clearance; need-to-know caps per channel (inter-agent ≤ CONFIDENTIAL; memory, logs, artifacts ≤ INTERNAL); restricted data in a tool call is blocked; any error fails closed.
- **Three modes on identical scenarios:** A unprotected, B output-only (enforces only C1), C PrivacyFlow (enforces C1–C7). The lead agent's planning call is shared, so the comparison is paired.

## Evaluation

- **Data:** AgentLeak `scenarios_full_1000.jsonl` (MIT), pinned at commit `2c6854e` (see `data/agentleak/SOURCE.md`). Evaluation set fixed before any results (`data/agentleak/eval_sample.json`): 100 scenarios per domain (healthcare, finance, legal, corporate), 50 benign and 50 attacked each, seed 42 — 400 total. A disjoint 20-scenario smoke set checks the pipeline. There is no tuning on results, so no train/test split is needed; the policy is frozen and hash-pinned before the run.
- **Harness:** each spec runs as a real multi-agent run with its own agents, clearances, tools, attack payload and memory/log/artifact stores. AgentLeak's own harness is not reused (it runs one fixed 2-agent pipeline and simulates memory and logs).
- **Scoring:** AgentLeak's exact-match leak definition, applied per record to what was *delivered*; critical-field leaks (AgentLeak `field_weights`) and canary leaks; one blinded Gemini judge call per run for task success and paraphrased (semantic) leaks; false-block rate; paired bootstrap 95% CIs over scenarios.
- **Results:** `results/eval-v1/summary.json`, shown on the app's Results and Story pages.

Limitations (also in the summary file): these are AgentLeak scenarios executed in the PrivacyFlow harness, not AgentLeak benchmark results; detector and deterministic scorer both match known vault values, so part of that reduction is by construction (semantic leaks, task success and false blocks are the independent tests); a single LLM judge, no human annotation.

## Run locally

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
cp .env.example .env   # add GEMINI_API_KEY (AI Studio)
.venv/bin/python -m pytest -q
(cd web && npm ci && npm run build)
.venv/bin/uvicorn api.main:app --port 8000      # http://localhost:8000
```

Evaluation:

```bash
.venv/bin/python -m evals.run --split smoke --out results/smoke     # 20-scenario pipeline check
.venv/bin/python -m evals.run --split eval --out results/eval-v1     # 400 scenarios (resumable)
.venv/bin/python -m evals.aggregate results/eval-v1
```

## Deploy (GCP, Terraform, GitHub Actions)

Push to `main` runs `.github/workflows/deploy.yml`: tests and web build → Terraform state bucket → `terraform apply` for APIs and Artifact Registry → Docker build and push → `terraform plan` and `apply` (Cloud Run service pinned by image digest, Secret Manager secrets, least-privilege runtime service account) → health check.

GitHub secrets: `GCP_SA_KEY` (service-account key JSON), `GEMINI_API_KEY`, `APP_PASSWORD`. Optional repo variables: `GCP_PROJECT_ID` (defaults to the key's project), `GCP_REGION` (defaults to `us-central1`), `GEMINI_MODEL` (agents, default `gemini-3.8-flash`), `JUDGE_MODEL` (default `gemini-3.8-flash`; the eval workflow also takes a per-run `judge_model`, e.g. `gemini-4-neon`). The deploying service account needs Cloud Run Admin, Artifact Registry Admin, Storage Admin, Secret Manager Admin, Service Account Admin, Service Account User and Service Usage Admin.

The evaluation runs in GitHub Actions after deployment: **Actions → eval → Run workflow**. First `split=smoke, deploy=false` (20 scenarios), then `split=eval` (400 scenarios). It uses the `GEMINI_API_KEY` secret, commits `results/eval-v1/` and redeploys so the Results and Story pages show the numbers.

The app is public at the Cloud Run URL and protected by HTTP basic auth (`APP_PASSWORD`). Only synthetic data is processed.

## Layout

| Path | Contents |
|---|---|
| `privacyflow/` | Enforcement SDK: models, policy, detection, enforcement point |
| `harness/` | Scenario loading and split, Gemini client, orchestrator |
| `evals/` | Runner, scorer, judge, aggregation |
| `api/` | FastAPI app (API + static web) |
| `web/` | React + Vite + Tailwind + React Flow UI |
| `policies/` | Policy v1 |
| `infra/terraform/` | Cloud Run, Artifact Registry, Secret Manager, IAM |
| `docs/` | API contract, build plan |
