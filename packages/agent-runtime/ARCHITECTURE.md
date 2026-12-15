# ResearchOS Agentic Architecture v1

## Architecture decision
Use a deterministic supervisor with model-based research decisions and deterministic tool adapters. Do not use a free-form multi-agent chat as the control plane. A persistent ordered execution log connects agent outputs to each research run. Begin with a single worker; later introduce durable jobs and Postgres without changing agent interfaces.

```mermaid
flowchart TD
  Trigger[Manual or scheduled scan] --> Supervisor[Deterministic orchestrator]
  Supervisor --> Scout[Scout / source adapters]
  Scout --> Topic[Topic intelligence]
  Topic --> Gap[Gap discovery]
  Gap --> Scientist[Research scientist]
  Scientist --> Critic[Independent scientific critic]
  Critic --> Gate{Verdict}
  Gate -->|Revise within budget| Scientist
  Gate -->|Reject or exhausted| Archive[Reject or block]
  Gate -->|All gates pass| Human[Human review]
  Human -->|Approve| Charter[Experiment charter]
  Charter --> Issue[User-approved GitHub issue]
  Store[(Persistent knowledge store)]
  Scout <--> Store
  Topic <--> Store
  Gap <--> Store
  Scientist <--> Store
  Critic <--> Store
  Supervisor <--> Store
  UI[ResearchOS API and UI] <--> Store
```

All arrows from agent to agent are orchestrated by the supervisor; agents do not directly call each other. The reference runtime implements the state path Scout through human review-ready/blocked/rejected, not the charter, GitHub, dashboard, or live source/model components.

## Role and ownership
| Component | Owns | Reads | Tools |
|---|---|---|---|
| Supervisor (code) | next state, bounded revisions, audit | run state, gate output | DB transaction |
| Scout/source collector (code) | normalized source evidence | registered source configs | source adapters |
| Topic intelligence | paper-to-topic classification | corpus | metadata retrieval, embedding search (future) |
| Gap discovery | scoped open question + verified passages | topic, literature | targeted counter-search (future) |
| Scientist | falsifiable idea, baseline and pilot | gap, prior critique | read-only corpus and constraints |
| Critic | critique, independent gate verdict | full evidence and idea | read-only literature and protocol checks |
| Human | explicit approval/rejection | dossier | ResearchOS UI (future) |

IDs persist across revisions. The critic can request only bounded revisions; cannot approve its own proposal; human author retains research responsibility.

## State machine
SCOUT → TOPICS → GAPS → SCIENTIST → CRITIC
- CRITIC / revise: return to SCIENTIST with same idea_id, increment revision. After two revisions, BLOCKED.
- CRITIC / reject: REJECTED and archive reasons.
- CRITIC / advance: all required gates true AND valid evidence required; REVIEW_READY for live runs only. Fixture runs cannot be approved.
- REVIEW_READY / explicit human approval: APPROVED.
- Invalid contract or failed source/model call: BLOCKED with structured error. This version does not automatically retry a failed external call; a later durable runner should classify transient failures and retry within limits.
- Terminal state: repeated execution produces no new events.

## Shared contracts
Source → {fixture, papers:[{paper_id,title,abstract,source,canonical_url,publication_status}]}
Topics → {topics:[{topic_id,name,description,paper_ids}]}
Gaps → {gaps:[{gap_id,topic_id,question,novelty_scope,uncertainty,evidence:[{paper_id,passage}]}]}
Scientist → {idea:{idea_id,gap_id,title,hypothesis,method,baseline,dataset_plan,metric,compute_budget,disconfirming_result}}
Critic → {idea_id,verdict,rationale,issues,gates:{evidence,novelty,falsifiability,baseline,feasibility}}

Exact evidence passages must be in the stored abstract and point to existing paper IDs. That check verifies text provenance only, not that the passage scientifically supports the conclusion; an independent model and human must assess meaning, and a live source implementation must verify publication provenance.

## Persistence / component boundaries
Reference database: SQLite tables runs (state, revision, fixture flag) and append-only events (agent, kind, JSON payload, timestamp). Atomic compare-and-set transitions guard against stale state writes. The reference assumes a single worker: it does not guarantee exactly-once external model/tool calls under concurrency. Resume between completed stages is supported.
Production evolution: Postgres entities paper, paper_source, topic, paper_topic, gap, evidence, idea, evaluation, project and agent_run; persist canonical scholarly IDs, source/run provenance, prompt/model versions, cost and novelty-search coverage. Use a queue to lease jobs, idempotency keys for external calls, and budget enforcement. UI projects state from this database via an API.

## Build sequence
1. Replace JsonFileSource with actual source registry/adapters. Add normalized DOI/arXiv/OpenReview identities, deduplication, date/acceptance status and per-source health. Run against a small real corpus.
2. Implement the ResearchBackend interface with a real model and retrieval tool. Start one provider; constrain structured outputs and validate all evidence. Novelty remains unverified until targeted counter-search.
3. Add human-review dossier and approval API. Use immutable decisions and reason codes.
4. Add experiment-charter export, optional GitHub issue adapter requiring explicit approval.
5. Add scheduled runs, UI, and worker concurrency, then only optimize for scale.

## Initial deployable architecture
One service process (Python orchestrator + agents), one Postgres DB when deployed, one minimal UI/API process, adapters for sources, one model provider. Do not deploy a separate service per agent initially.
