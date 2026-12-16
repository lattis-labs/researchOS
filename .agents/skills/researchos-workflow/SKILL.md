---
name: researchos-workflow
description: Use for ResearchOS literature discovery, paper synthesis, evidence-backed gap analysis, experiment planning, or critique of a research proposal. Supports the repository's Scout through Critic workflow and runtime handoffs.
---

# ResearchOS workflow

Start with the user's question, available evidence and constraints. Use only the stages needed for the requested deliverable. For a full workflow, carry stable paper, topic, gap and idea IDs through the stages. These are reasoning steps within one task.

## Scout

From the repository root, search the local published library with [search.py](scripts/search.py).

```sh
python3 .agents/skills/researchos-workflow/scripts/search.py self-distillation --topic continual-learning --limit 5
```

The helper uses the same publication filter as Papers and Areas. The map has a narrower author ranking. All query words must match across title, authors, ID, topics or preview. Try expanded acronyms and alternate terms separately. Results favor title matches, then recency. The snapshot date and match total describe only the local search.

Follow each relevant publication URL. Check the version, authors, venue, track and date against the primary source. For current coverage or novelty, search beyond the snapshot, including recent preprints when in scope. Label publication status and date proxies. Merge versions by DOI or OpenAlex ID and check similar titles against authors and methods. Keep ambiguous matches visible. Record search scope and inaccessible sources.

## Topics and evidence

Use existing topic IDs from the catalog. Compare papers on the same question, method, data split, baseline and outcome. Attach a paper ID, source link and section, figure or table to each material finding. Label abstract-only evidence. A truncated preview can help select a paper but cannot establish that an experiment is absent. Keep incomparable metrics separate.

## Gaps

For each candidate question, identify the closest prior work, what it actually tested, and the remaining uncertainty. Distinguish an author-stated limitation from your inference. Search for counterexamples using alternative method names and related benchmarks. Narrow or drop a gap when prior work answers it. State the scope within which novelty remains plausible.

## Scientist

Turn a selected gap into a falsifiable hypothesis. Specify the intervention, strongest relevant baseline, matched compute or data controls, dataset version and held-out split, leakage checks, primary metric, uncertainty estimate and a result that would disconfirm the hypothesis.

For a ResearchOS plan, link the source paper IDs and use the fields in apps/researchos-web/experiments.js. Include checkpoint revision, code and environment, hardware, training settings and seeds, evaluation, estimated GPU-hours and cost, and artifact locations when known. Mark estimates and unknowns. Separate paper-reported results, observations from supplied logs and proposed runs. The web app stores plans locally. A proposal does not launch training.

## Critic and handoff

Check evidence, novelty, falsifiability, baseline and feasibility separately. Explain the strongest objection and the smallest test or revision that resolves it. Advance only if all five pass. Otherwise recommend revision or rejection, identifying the failed checks. Preserve the idea ID across revisions. Advancement sends a proposal to human review.

For a full brief, lead with the recommendation, then give the supporting comparison, open question, proposed test and unresolved risks. For a runtime JSON handoff, follow packages/agent-runtime/researchos/contracts.py and call validate(State(stage), output, context) in stage order with prior validated outputs keyed by stage. Map catalog id to paper_id and url to canonical_url. Obtain the actual abstract before populating the scout record. Gap passages must be exact substrings of the stored abstract. If evidence is missing, report the blocked handoff. The reference CLI uses fictional fixtures and cannot supply research evidence.
