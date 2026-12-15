# ResearchOS Agentic Architecture — Reference Runtime

This package is a runnable offline architecture scaffold, not an operational research lab. It implements the coordinator, typed output validation, persistent run and event state, controlled scientist–critic revision loop, and fail-closed approval logic. It has no third-party dependencies (Python 3.11+).

## Run
From this directory:
```bash
python -m researchos.cli --db researchos.db
python -m unittest discover -s tests -v
```
The default fixture has two fictional paper records, and the backend returns scripted synthetic outputs. The demonstration intentionally ends in REJECTED after one revision: it cannot establish novelty or feasibility. All data is synthetic and must not be used as research evidence.

To resume or inspect a prior persisted run:
```bash
python -m researchos.cli --db researchos.db --run-id <printed-run-id>
```
An already completed run does not produce additional events.

## Files
- ARCHITECTURE.md: system diagram, responsibility boundaries, contracts and build sequence
- researchos/contracts.py: contracts, allowed states, evidence and gate checks
- researchos/store.py: persistent SQLite state and event log
- researchos/orchestrator.py: deterministic state transitions, bounded revision loop, human approval method
- researchos/agents.py: role instructions, JSON file source and fixture backend
- researchos/cli.py: executable demo
- fixtures/papers.json: explicitly fictional example inputs
- tests/test_workflow.py: six automated workflow tests

## Next implementation
Implement a real Source adapter and then a ResearchBackend with live model calls and targeted retrieval. Do not enable human approvals in production until source provenance, independent novelty checks, budgets and security are implemented. The reference has no live connectors, LLM calls, actual analysis, UI, GitHub actions, automatic external-call retries, or parallel execution. SQLite and synchronous calls are deliberate development simplifications. See ARCHITECTURE.md for the upgrade path.
