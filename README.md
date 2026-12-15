# ResearchOS

Lattis Labs' research operating system for literature intelligence, ideation, experiment design, implementation, and scientific publication.

## Monorepo

| Path | Purpose |
|---|---|
| `apps/researchos-web/` | ResearchOS dashboard and research catalog (static, no dependencies) |
| `registry/labs.json` | Fourteen academic and industry lab sources |
| `registry/lab-papers.json` | Fifteen source-linked recent research records and provenance |
| `packages/agent-runtime/` | Python reference implementation of the orchestrator and test fixtures |
| `scripts/sync_lab_catalog.py` | Regenerates the frontend catalog from registry JSON |
| `docs/architecture.md` | Research atlas architecture |

The website contains 23 records (8 original proceedings records and 15 newly curated records), 10 research areas, and 12 agent specifications. The lab registry is curated, not an exhaustive six-month corpus. Source affiliation is explicit: broader institutional discovery sources are not necessarily exact subgroup affiliations. Venue status distinguishes conference records, preprints and research reports.

## Start locally

```bash
python -m http.server 8000 --directory apps/researchos-web
```

Open http://localhost:8000/. After editing the registry, run `python scripts/sync_lab_catalog.py` from the root to refresh the frontend overlay.

Reference runtime (Python 3.11+):

```bash
cd packages/agent-runtime
python -m researchos.cli
python -m unittest discover -s tests -v
```

The website is a static frontend and does not call the Python runtime or live LLM/source connectors. The runtime uses fictional fixtures and scripted responses. Neither has performed real experiments or autonomous research. No secrets or hosting identity are included.

## Next implementation

1. Add scheduled and incremental source ingestion with canonical ID deduplication and fact verification.
2. Generate paper intelligence, topic clusters, and evidence-backed research-gap dossiers.
3. Connect the live agent runtime to the UI and shared persistent state.
4. Implement human-approved experiment execution, reproducibility auditing and manuscript preparation.

The deployed private ResearchOS website is managed separately from this repository; pushing the monorepo does not automatically deploy the hosted site.
