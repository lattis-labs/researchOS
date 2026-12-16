---
name: paper-search
description: Collect recent LLM papers into the ResearchOS SQL discovery queue, replay saved responses, or troubleshoot source coverage.
---

From the repository root run `python3 scripts/run_discovery.py`. For a targeted search choose --sources openalex semantic arxiv or individual proceedings feeds. Use --as-of YYYY-MM-DD for the six-month window. To reproduce an import use --save with a private directory, then --replay with the same directory, date, sources and limit.

Inspect research-inventory/discovery.json for run status, source errors and page limits. A partial run exits 2 and retains successful feeds. Report coverage gaps and avoid repeating throttled requests. Use discovery_papers filtered by run_id. Keep preprints separate. For broader literature questions follow up with targeted primary-source searches.
