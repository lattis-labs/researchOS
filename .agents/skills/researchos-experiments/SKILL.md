---
name: researchos-experiments
description: Design a bounded, reproducible experiment protocol for a ResearchOS study and register its version for scientific review.
---

Inspect the chosen generated idea with `python3 scripts/inventory.py report`. Check original source passages, prior studies, proposed distinction and disconfirming result. Preserve the study ID. Use registry/experiment-plans.json for the JSON structure. A custom file can contain a single study.

Make the experimental unit, control conditions, held-out split, matched resources and primary estimator explicit. Show how the number of cases, interventions, repeats and seeds multiply into the budget. Specify uncertainty intervals at the correct sampling unit, leakage checks, stopping conditions and artifacts. List missing revisions, compute assumptions and unresolved controls in open_items. Keep pilot findings separate from any held-out test.

Run `python3 scripts/experiment_review.py prepare --plans PATH` from the root. Return the fingerprint and research-inventory/reviews.html. Changing a plan creates a new review version. Never infer that preparing a design authorizes execution.
