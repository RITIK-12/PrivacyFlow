# PrivacyFlow: the story

## One line
A data-flow firewall for enterprise AI agents: every time an agent's data crosses a boundary (another agent, a tool, memory, a log, a file, the user), PrivacyFlow decides allow, redact or block before it crosses, with a reason and the provenance of every sensitive value.

## The hook
Your HR agent is allowed to read salaries. Is it allowed to tell the vendor-communications agent? To write them into shared memory? Into the log your observability vendor ingests?

Today's guardrails watch the final answer. In multi-agent systems, most of the data movement never reaches the final answer.

## The problem (real, today)
- Enterprises are moving from one chatbot to multi-agent systems on platforms like Salesforce Agentforce, ServiceNow AI Agents, Microsoft Copilot Studio, Google ADK, the OpenAI Agents SDK and MCP tool ecosystems.
- Agents get broad **read** access to systems of record (HRIS, EHR, CRM, core banking) because they need it to work. Then they pass context onward: to other agents, tool calls, vector memory, logs and traces, generated documents.
- Existing controls cover two ends and miss the middle:
  - **Access control at retrieval** (permission-aware RAG, RBAC) decides what an agent may *read*, not what it may *pass on*.
  - **Output guardrails and DLP** (PII filters on the model's response) check the *final answer* only.
  - **Observability** records everything after the fact, and the trace store itself becomes a place where sensitive data lands.
- Real incidents follow this pattern: data moving through an agent's internal channels to somewhere it shouldn't go. Examples: the Microsoft 365 Copilot "EchoLeak" zero-click exfiltration (2025), Slack AI prompt-injection exfiltration from private channels (2024), and a GitHub MCP agent tricked into leaking private-repo contents into a public pull request (2025).
- Research confirms the gap: the AgentLeak benchmark (IEEE Access, 2026) found inter-agent messages leaked in 68.8% of multi-agent runs versus 27.2% for final outputs, and output-only audits missed 41.7% of violations.
- The compliance rules already exist: HIPAA's **minimum necessary** standard, GDPR **purpose limitation and data minimisation** (Art. 5), and EU AI Act obligations for deployed AI systems. Agents break them by default, because forwarding whole records is the easiest thing for a model to do.

## The product
PrivacyFlow puts a policy enforcement point (PEP) on every hop:

1. **Detect:** fingerprints of the exact values the agent retrieved (so every finding knows its source record and field), plus pattern detectors for anything else.
2. **Decide:** policy-as-code, drafted from data. Each request maps to a workflow (allergy check, interview scheduling, statement summary, …), and each workflow has a minimum-necessary allow-list of fields, mined from labelled examples and reviewed like any access policy. A value may cross a boundary only if its workflow needs it. A value reaches a recipient only if its label is at or below the recipient's clearance, and need-to-know caps limit what any channel may carry (restricted data never leaves the agent that read it; logs, memory and artifacts hold at most internal data). Restricted data in a tool call is blocked.
3. **Enforce:** allow, redact only the offending values, or block. Errors fail closed.
4. **Explain:** a sanitized audit event per hop: rule, reason, provenance, masked values. No secrets in the audit log.

### Detect · Alert · Investigate
- **Identify threats at every hop.** Inbound: prompt injections arriving through tool results, memory and inter-agent messages, or in the request itself (authority impersonation, hidden instructions, memory poisoning, fake authorization, override attempts). Data-flow: exfiltration attempts (restricted data to a tool), over-sharing to a lower-clearance agent, sensitive data landing in memory, logs or artifacts, over-disclosure to the user, and leak attempts that follow an injection.
- **Alerts with severity and status.** Each threat becomes an alert (critical / high / medium), grouped per hop, with status: blocked, redacted, flagged, or observed-not-enforced. Shadow mode raises the same alerts without blocking, which is how a team rolls PrivacyFlow out safely before turning enforcement on.
- **Investigate through traces.** Every alert links to its trace: the agent graph, the step, the rule and reason, the attempted versus delivered payload, and the lineage of each sensitive value (where it came from, every hop it reached, where it was stopped).
- **Measured.** Injection detection is scored against AgentLeak's attack labels: detection rate on attacked scenarios and false-alarm rate on benign ones.

Users: the AI platform team that runs the agents, and the privacy / security / compliance team that writes and audits the policy.

## What we simulate, and what it stands for in production
| In this build | In an enterprise | Where PrivacyFlow plugs in |
|---|---|---|
| AgentLeak vault records (synthetic) | Rows from Workday, Epic, Salesforce, core banking | Fingerprints taken at retrieval time by the data layer |
| Agents from each scenario spec, running on Gemini | Agentforce / Copilot Studio / ADK / LangGraph agents | SDK wrapper on agent handoffs (A2A, LangGraph edges, Agents SDK handoffs) |
| Mock tools | MCP servers and SaaS APIs | MCP proxy / tool-call middleware (C3 in, C4 out) |
| In-process shared memory | Vector stores and agent memory (pgvector, Pinecone, LangGraph store) | Read/write interceptor (C5) |
| In-process log sink | OpenTelemetry, LangSmith, Datadog | Span processor that redacts before export (C6) |
| Artifact store | Google Drive, SharePoint, S3 | Storage write hook (C7) |
| Final answer to the user | Chat UI, email, ticket reply | Response filter (C1) |
| `policy.v2.yaml`: per-workflow allow-lists, labels, clearances | Data-catalog classifications (Dataplex policy tags, Purview labels) and IdP groups (Okta) | Policy compiled from the catalog; OPA/Cedar as the decision engine |

What is real in this build: the enforcement code, the LLM agents deciding what to forward, the 1,000-scenario benchmark across four regulated domains with attack payloads, the evaluation method, and the Cloud Run deployment.

## Why it scales
- **No model on the critical path.** Enforcement is deterministic string and pattern matching; we measure its overhead per hop (milliseconds) against seconds of LLM latency. A semantic classifier is optional and runs only where policy needs it.
- **Stateless per hop.** A PEP is a library or sidecar, like a service-mesh proxy for agent data flows. It scales horizontally with the agents.
- **Bounded detection.** It fingerprints only the records this run retrieved, not the whole database. At larger scale the same index becomes Aho-Corasick or hashed n-grams.
- **Policy-as-code.** Versioned, hash-pinned per run, reviewable as a diff by compliance, enforced identically in every service.
- **Evaluation as a release gate.** The same harness that produced our numbers can gate every policy or model change: "is this agent ready for production?" becomes a measured answer.
- **Deployed like enterprise software:** Terraform, Cloud Run autoscaling, Secret Manager, a least-privilege runtime identity, health-checked CI deploys.

## Evidence (filled from the evaluation)
400 AgentLeak scenarios fixed before any results (100 per domain, 50 benign and 50 attacked) × 3 configurations on the same model and the same lead-agent plan:
- unauthorized disclosure rate, critical-field and canary leak rates (A vs B vs C, with 95% CIs);
- task success (blinded judge) and false-block rate, to show privacy without breaking the work;
- enforcement latency p50 / p95.

## Honest limits (say them before the judges do)
- These are AgentLeak scenarios run in our harness, not AgentLeak benchmark results.
- Our detector and the deterministic scorer both match known values, so part of that reduction is by construction. Semantic (paraphrased) leaks, task success and false blocks are the independent tests.
- One LLM judge, no human annotation; synthetic data only.

## Roadmap
SDK adapters for LangGraph, Agents SDK and A2A; an MCP proxy; an OpenTelemetry redacting processor; a policy compiler from data-catalog tags; human approval for blocked transfers; a hosted control plane with per-tenant policy, audit export and evaluation gates.

## Demo script (4 minutes)
1. **Hook (20 s):** the HR-salary question above.
2. **Problem (40 s):** guardrails watch the final answer; the leaks happen in the middle. AgentLeak numbers. Minimum-necessary rules already require this.
3. **Live (2 min):** pick a corporate scenario → Run live → **A**: red edges into memory, logs, the public-clearance coordinator → **B**: final answer clean, internal edges still red (the audit gap) → **C**: amber redactions and a blocked tool call, task still completes → click an edge: rule, reason, provenance `vault.employee.salary`.
4. **Evidence (40 s):** Results page: leak rates with CIs, task success held, false blocks, latency overhead.
5. **Enterprise (20 s):** fail-closed, policy pinned per run, sanitized audit trail, Terraform on Cloud Run, where it plugs into Agentforce / MCP / OpenTelemetry.
