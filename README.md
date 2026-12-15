# ResearchOS

Agentic research organization for discovery, literature analysis, scientific ideation, experimental validation, and manuscript preparation.

## Current implementation

- **Website**: a standalone, responsive control center for 12 agent specifications, workflow map, 10 research areas, a source-linked seed paper collection, candidate idea inventory and local workflow simulation.
- **Runtime**: a Python reference orchestrator with persisted state and evidence contracts, bounded scientist–critic revision, and failure gates.
- **Architecture**: design and implementation status in [docs/architecture.md](docs/architecture.md) and [runtime/ARCHITECTURE.md](runtime/ARCHITECTURE.md).

The website is a static frontend; it does not call the Python reference runtime or any live LLM/source connector. The runtime uses fictional fixtures and scripted responses. Neither has performed real experiments or autonomous research. No secrets or hosting identity are included in this repository.

## Start locally

Website (no dependencies):

```bash
python -m http.server 8000 --directory web
```

Open http://localhost:8000/.

Reference runtime (Python 3.11+):

```bash
cd runtime
python -m researchos.cli
python -m unittest discover -s tests -v
```

The synthetic demonstration cannot approve a scientific proposal. It intentionally rejects the example after revision because novelty and feasibility have not been established.

## Next implementation

1. Connect an authoritative paper metadata source and provenance checks.
2. Add real structured LLM analysis with source-grounded retrieval.
3. Connect research records and run statuses to the dashboard.
4. Implement human-approved experiment planning and execution.
5. Add verified manuscript and publication workflows.

The deployed private ResearchOS website is managed separately from this repository; pushes here do not automatically deploy the hosted site.
