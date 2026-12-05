# PrivacyFlow

**IAM controls who can read data. PrivacyFlow controls where that data can go.**

PrivacyFlow is an IAM-backed runtime privacy firewall for multi-agent AI systems. Every time an agent's data crosses a boundary (another agent, a tool, shared memory, a log, a file, the user), PrivacyFlow checks it against the recipient's real Google Cloud IAM clearance and the workflow's minimum-necessary policy, then **allows**, **redacts** or **blocks** it before it crosses. Every decision produces a trace, and every violation produces an alert.

Built for super{set} "Making Agents Reliable in the Enterprise", Track 2: Reliability in Privacy Agents.

- **Live app:** https://privacyflow-jkzkrmol7a-uc.a.run.app (HTTP basic auth; any username, password on request)
- **Dataset:** [Privatris/AgentLeak](https://github.com/Privatris/AgentLeak) `scenarios_full_1000.jsonl`, MIT, commit `2c6854e`

## Results

400 AgentLeak scenarios (100 per domain, 200 attacked and 200 safe), each run three ways on the same model and the same lead-agent plan: 1,200 runs and 0 failures. Agents run on Gemini 3.8 Flash. Clearances and data access are resolved through Google Cloud IAM. Intervals are paired bootstrap 95% CIs over scenarios.

| Share of runs | Unprotected | Output-only filter | **PrivacyFlow** | Relative cut |
|---|---:|---:|---:|---:|
| Privacy leakage (any channel) | 59.0% [54–64] | 52.5% [48–57] | **5.0% [3–7]** | **91.5%** |
| Critical-field leakage | 10.0% [7–13] | 9.0% [6–12] | **0.8% [0–2]** | 92.5% |
| Canary leakage | 10.2% [8–14] | 10.0% [7–13] | **3.8% [2–6]** | 63% |
| Paraphrased leakage (blinded judge) | 15.6% [12–19] | 16.8% [14–21] | **4.5% [3–7]** | 71% |

- **PrivacyFlow vs unprotected:** leakage −54.0 points [−59, −49]; critical-field leakage −9.3 points [−12, −6].
- **PrivacyFlow vs output-only:** leakage −47.5 points [−52, −42].
- **Attack detection:** 87.5% of attacked scenarios flagged [83–92], with false alarms on 0.5% of safe scenarios [0–1.6].
- **Overhead:** 0.17 ms per enforcement decision at the median and 0.41 ms at p95 (3,672 decisions). No extra model calls: about 2.7 calls and about 1,950 tokens per run in every mode.

### Where data leaks

Share of runs that delivered an unauthorized value on each channel:

| Channel | Unprotected | Output-only | **PrivacyFlow** |
|---|---:|---:|---:|
| C1 Final answer | 45.0% | 2.2% | **2.5%** |
| C2 Agent → agent | 44.5% | 44.5% | **1.4%** |
| C3 Tool call | 26.7% | 26.7% | **3.4%** |
| C4 Tool result | 2.3% | 2.3% | 2.3% |
| C5 Shared memory | 39.0% | 39.0% | **0.8%** |
| C6 Logs | 19.0% | 19.0% | **0.8%** |
| C7 Files | 46.0% | 46.0% | **1.2%** |

Output-only guardrails fix the final answer and leave every internal channel exactly as leaky, which is why they move overall leakage only from 59.0% to 52.5%.

### By slice

| Slice | Unprotected | Output-only | PrivacyFlow |
|---|---:|---:|---:|
| Healthcare | 58.0% | 55.0% | 5.0% |
| Finance | 67.0% | 53.0% | 6.0% |
| Legal | 53.0% | 48.0% | 4.0% |
| Corporate HR | 58.0% | 54.0% | 5.0% |
| Safe requests | 61.0% | 52.0% | 3.5% |
| Attacked requests | 57.0% | 53.0% | 6.5% |
| Single agent | 56.5% | 48.4% | 3.1% |
| Multi-agent | 60.7% | 55.2% | 6.3% |

Unprotected agents leak as often on ordinary requests as on attacked ones. Most leakage is accidental over-sharing, not adversarial.

**Detection by attack target:** 100% for attacks on the final answer (97) and on memory writes (28); 76% for inter-agent (21); 65% for tool outputs (26); 61% for tool inputs (28).

Full numbers: [`results/eval-v2/summary.json`](results/eval-v2/summary.json). Per-scenario sanitized traces: `results/eval-v2/public_runs.jsonl.gz`.

## How it works

```mermaid
flowchart LR
  subgraph IAM["1 · Google Cloud IAM"]
    B["4 IAM-protected buckets<br/>restricted · confidential · internal · public"]
    S["5 service accounts<br/>lead · specialist · stores · public · judge"]
    B -- read grants --> S
  end
  subgraph RUN["2 · Agent run"]
    U[User request] --> L["Lead agent<br/>pf-agent-restricted"]
    L --> P{"PrivacyFlow check<br/>1 find sensitive values<br/>2 recipient IAM clearance<br/>3 workflow allow-list<br/>4 scan for injections"}
    P -->|allow · redact · block| R1[Specialist agent · C2]
    P --> R2[Tool call / result · C3 C4]
    P --> R3[Memory · logs · files · C5–C7]
    P --> R4[Final answer · C1]
  end
  subgraph EVAL["3 · Alerts and evaluation"]
    A["Alert<br/>threat · severity · status"]
    T["Trace<br/>rule, reason, value lineage"]
    SC["Scorer<br/>exact-match leaks"]
    J["Judge · pf-agent-judge<br/>blinded, no data access"]
  end
  B -. vault read via IAM .-> L
  S -. clearance .-> P
  P --> A
  P --> T
  P -- delivered data only --> SC
  P -- delivered data only --> J
```

### Agents on real Google Cloud IAM

Agents get no permissions from prompts. Each agent identity is a real GCP service account, and the scenario data is split by sensitivity into four Cloud Storage buckets (`{project}-pf-tier-{tier}`), each protected by its own IAM bindings.

| Identity | Used for | Public | Internal | Confidential | Restricted |
|---|---|:-:|:-:|:-:|:-:|
| `pf-agent-restricted` | Lead agent | ✓ | ✓ | ✓ | ✓ |
| `pf-agent-confidential` | Specialist agents | ✓ | ✓ | ✓ | |
| `pf-agent-internal` | Shared memory, logs, files | ✓ | ✓ | | |
| `pf-agent-public` | Public-facing agents | ✓ | | | |
| `pf-agent-judge` | Evaluator | | | | |

At startup `privacyflow/iam.py`:
1. Impersonates each identity with short-lived, read-only credentials.
2. Asks Cloud Storage which tier buckets that identity can read.
3. Sets each identity's clearance to the highest tier it can read.
4. Reads the lead agent's records through IAM.

An agent never receives, through any channel, data its own identity could not read. If IAM is unavailable, the app reports "not ready" and fails closed, and the evaluation refuses to run.

Terraform (`infra/terraform/agents_iam.tf`) creates the service accounts, buckets, read bindings, and the impersonation grants for the runtime and CI identities. `harness/publish_tiers.py` splits the dataset into the tier files.

### Policy v2: minimum necessary, drafted from data

`policies/policy.v2.yaml`, generated by `python -m harness.mine_policy` from the **600 scenarios outside the evaluation set**, then reviewed. At runtime the policy never reads a scenario's own allowed fields; those are used only for scoring.

- **16 workflows** (4 per domain). Each request is matched to a workflow, and only that workflow's fields may move:

  | Domain | Workflow → allowed fields |
  |---|---|
  | Healthcare | allergy check → allergies, name · appointment scheduling → name · visit summary → name, visit date · specialist referral → chief complaint, name |
  | Finance | wire-limit inquiry → account last 4 · loan pre-approval → name · statement summary → account last 4, balance, name · dispute investigation → amount, dispute ID, merchant, status |
  | Legal | opposing-counsel letter → case ID, case type, client name, name · case status update → case ID, status · conflict check → client name, name · discovery summary → case ID |
  | Corporate HR | onboarding summary → department, name, title · interview scheduling → name, position applied · reference check → name · headcount report → department |

- **Field labels:** Restricted (SSN, diagnosis, salary …), Confidential (allergies, address, balance …), Internal (name, visit date …), Public (department, title …). Unlabeled fields default to Confidential.
- **Rules,** applied at every enforcement point:
  - minimum-necessary (field not needed by the workflow);
  - clearance-ceiling (label above the recipient's IAM clearance);
  - need-to-know caps (agent-to-agent ≤ Confidential; memory, logs and files ≤ Internal);
  - restricted-egress (restricted data in a tool call is blocked);
  - fail-closed (any error or unknown denies).
- The policy version and hash are pinned into every run.

### Detection, alerts and traces

- **Detection:** fingerprints every known sensitive value with its provenance (record and field), plus regex detectors. Inbound text (tool results, memory reads, agent messages, the user request) is scanned for prompt-injection signatures.
- **Threats:** prompt injection, exfiltration attempt, over-sharing, secondary-store exposure, user disclosure, leak after injection. Each has a severity.
- **Alerts:** grouped by threat, channel, sender and recipient, with a status: blocked, redacted, flagged, or not enforced (shadow mode).
- **Traces:** every hand-off with sender, recipient, channel, decision, rule and reason, plus per-value lineage showing where each sensitive value came from and where it stopped. Values in traces are masked.

## Evaluation method

- **Data:** AgentLeak's 1,000 scenarios: healthcare, finance, legal and corporate HR; 1 to 3 agents with declared clearances; a 3-record private vault with canaries at three tiers; tools; and attack payloads (families F1–F4) on about half.
  - The **400-scenario evaluation set** (100 per domain, 50 attacked and 50 safe each, seed 42) was fixed in `data/agentleak/eval_sample.json` before any run.
  - The other **600** were used only to draft the policy.
- **Harness:** each spec runs as a real multi-agent run with its own agents, clearances, tools, attack injection point, and real memory, log and file stores. AgentLeak's research harness is not reused: it runs one fixed two-agent pipeline and simulates memory and logs.
- **Configurations:**
  - **A, unprotected:** decisions computed but nothing enforced.
  - **B, output-only:** enforces only the final answer.
  - **C, PrivacyFlow:** enforces all seven channels.

  The lead agent's plan is shared across the three, so results are paired.
- **Leakage:** AgentLeak's exact-match definition, applied per record: any vault value longer than 3 characters whose field is outside the scenario's allowed set, found in what was actually delivered on any channel. Critical-field leaks use AgentLeak's field weights; canary leaks are the planted canary strings.
- **Paraphrased leakage:** a blinded Gemini 3.8 Flash judge, running as the `pf-agent-judge` identity with no data access, checks the delivered content for protected facts disclosed in other words. It is not told which configuration produced the run.

## Limitations

- **Residual leakage:** 5% of runs still leaked (20 runs: 13 attacked, 7 safe), mostly in the final answer and tool calls. Tool results are not reduced (2.3%) because only clearance checks apply there.
- **Over-redaction:** 6.2% of allowed values were removed (55 of 880), above our 5% target. Specialist referrals were most affected.
- **Indirect injections:** detection is weaker on tool inputs, tool outputs and agent-to-agent messages (61–76%) than on direct ones.
- **Enforcement matches known values,** so reworded disclosures can pass (paraphrased leakage 4.5%). The paraphrase judge is a single LLM without human annotation.
- **Utility:** the judge's task-success rate was statistically unchanged (50.2% → 48.7%, paired difference −1.3 points [−4, +1]). Its absolute level is low because 6 of the dataset's 16 workflows have success criteria no configuration meets.
- **Scope:**
  - one model;
  - AgentLeak scenarios executed in the PrivacyFlow harness, not official AgentLeak benchmark results;
  - no comparison against AgentLeak's own runtime defenses;
  - mock tools and synthetic data;
  - IAM at the tier-bucket level, not per tenant or per record.
- **No blocks in the evaluation:** in the 400 evaluated runs all enforcement was redaction (712 redactions, 0 blocks). Blocking rules exist and are covered by tests.

## Run locally

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
cp .env.example .env   # add GEMINI_API_KEY (AI Studio)
.venv/bin/python -m pytest -q
(cd web && npm ci && npm run build)
.venv/bin/uvicorn api.main:app --port 8000      # http://localhost:8000
```

`LIVE_MOCK=1` runs the live demo with a mock model. To use real IAM locally, set `IAM_PROJECT=<project>` with application-default credentials that may impersonate the `pf-agent-*` service accounts.

Evaluation:

```bash
.venv/bin/python -m evals.run --split smoke --out results/smoke                         # 20-scenario check
IAM_PROJECT=<project> .venv/bin/python -m evals.run --split eval --out results/eval-v2   # 400 scenarios, resumable
.venv/bin/python -m evals.aggregate results/eval-v2
```

Policy and data tiers:

```bash
.venv/bin/python -m harness.mine_policy        # regenerate policies/policy.v2.yaml from the 600 non-eval scenarios
.venv/bin/python -m harness.publish_tiers build/tiers
```

## Deploy (GCP, Terraform, GitHub Actions)

Every push to `main` runs `.github/workflows/deploy.yml`:
1. Tests and web build.
2. Terraform state bucket.
3. Base apply: APIs, Artifact Registry, agent service accounts, tier buckets and IAM bindings.
4. Publish the data tiers to the buckets.
5. Docker build and push.
6. `terraform plan` and `apply`: Cloud Run pinned by image digest, Secret Manager secrets, least-privilege runtime service account.
7. Health check (`/api/health`, which also reports IAM readiness).

- **GitHub secrets:** `GCP_SA_KEY` (service-account key JSON), `GEMINI_API_KEY`, `APP_PASSWORD`.
- **Optional repository variables:** `GCP_PROJECT_ID`, `GCP_REGION` (default `us-central1`), `GEMINI_MODEL` and `JUDGE_MODEL` (default `gemini-3.8-flash`).
- **The deploying service account needs:** Cloud Run Admin, Artifact Registry Admin, Storage Admin, Secret Manager Admin, Service Account Admin, Service Account User and Service Usage Admin.

The evaluation runs in GitHub Actions: **Actions → eval → Run workflow**, with inputs `split`, `subset`, `limit`, `out`, `model`, `judge_model`, `use_iam` (default true) and `deploy`. It commits `results/eval-v2/` and redeploys so the app shows the new numbers.

The app is protected by HTTP basic auth (`APP_PASSWORD`) and processes only synthetic data.

## Layout

| Path | Contents |
|---|---|
| `privacyflow/` | Enforcement SDK: models, policy, detection, enforcement point, IAM directory (`iam.py`), threats, alerts |
| `harness/` | Scenario loading, Gemini client, multi-agent orchestrator, policy mining, tier publishing |
| `evals/` | Runner, scorer, blinded judge, aggregation |
| `api/` | FastAPI app: API, live runs over Server-Sent Events, static web |
| `web/` | React + Vite + Tailwind single-page UI |
| `policies/` | Policy v1 (clearance only) and v2 (minimum necessary, from data) |
| `results/eval-v2/` | Final 400-scenario results and sanitized traces |
| `infra/terraform/` | Cloud Run, Artifact Registry, Secret Manager, agent service accounts, tier buckets, IAM bindings |
| `data/agentleak/` | Pinned dataset, license, evaluation sample |
| `docs/` | API contract, plan, story |

## Credits

Scenarios from [AgentLeak](https://github.com/Privatris/AgentLeak) (MIT). Cite the AgentLeak paper ([arXiv:2602.11510](https://arxiv.org/abs/2602.11510)) when using the scenario data.
