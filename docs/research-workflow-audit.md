# ResearchOS workflow audit

Local workspace review · 15 December 2026

**First milestone** — A researcher can turn a saved set of papers into a reviewable hypothesis with traceable evidence, then reopen the decision and its supporting material. Keep the current public atlas static. Run the first pilot privately with versioned files and the existing Python runtime.

## Researcher journey

| Step | Available today | Missing handoff |
| --- | --- | --- |
| Discover | Map, 10 areas, search, filters, previews, related papers and bookmarks | Start a project from filtered results. Record the question, time window, inclusion criteria and selected IDs. |
| Collect | 741 eligible publications, 281 in the ranked map, a scheduled ACL candidate scan and registry generators | A reproducible multi-source search with deduplication, a persistent review queue and coverage reports. Keep preprints separate. |
| Read | 696 records with abstract text, 573 PDF links | 693 excerpts end in an ellipsis. 18 papers have neither an excerpt nor a PDF link. Record text coverage, document version and precise evidence locations before analysis. |
| Compare | Topic tags, survey filters, citations and a curated reading guide | A comparison table of methods, tasks, datasets, splits, baselines, metrics, results and limitations with links to the supporting passages. Flag incompatible comparisons. |
| Propose | Three example hypotheses with baseline, metric, compute estimate and risk | None retains supporting IDs. Produce a gap report with conflicting evidence, closest prior work, uncertainty and a falsifiable proposal. |
| Review | Local shortlist and archive actions. Offline scientist and critic loop with an event log | Shared proposal versions, reviewer identity, reasons, revision requests and explicit approval tied to a specific version. |
| Select models | 827 catalog records, provider filters, model specifications and references | A model selection tied to a protocol, including model revision, actual provider, access, license, budget and availability check. |
| Execute | Experiment stages and agent descriptions | A reviewed protocol, versioned data and code, a bounded pilot job, cancellation, logs, metrics and independent reproduction. |
| Publish | Venue calendar, reviewer calls and GitHub issue tracker integration | Evidence-linked manuscript claims, versioned drafts, author review and links from each submission plan to its project, manuscript and experiment records. |

## Verified defects and priority order

### P0 — Fix evidence and scope before live generation

1. **Restore hypothesis citations.** The original three proposals use eight references to seven distinct legacy IDs. None resolves in the current full library. [The generator](../scripts/sync_lab_catalog.py#L47) builds the published collection from OpenAlex and filters proposal references against the smaller ranked sample. Map verified equivalents using identifiers and checked metadata. Preserve unresolved references in the review report. A change to the filter alone cannot repair the IDs. Fail review if an evidence-backed claim has no source.
2. **Honor source selection.** With all sources turned off, [Runs](../apps/researchos-web/app.js#L840) still reported 281 matching papers. Filter by selected source IDs and area, deduplicate by paper ID and display which corpus is used. Zero sources must produce zero matches or disable Start. Persist the actual ID list with the run.
3. **Retain reviewed paper analysis.** The generator validates ACL summaries, questions and methods but builds visible records separately. None of the 741 displayed records carries those fields. Join reviewed annotations to verified papers by canonical ID. The [excerpt generator](../scripts/sync_paper_details.py#L42) truncates text for display. Preserve a separate analysis input and label abstract-only conclusions. Never infer a reported result from a title or missing passage.

### P1 — Connect one real research loop

1. **Project record.** Add “Start research” to Saved and filtered Papers. Export a versioned manifest with a stable project ID, question, scope, selected paper IDs, catalog snapshot, owner and exclusions. Reopening it should reproduce the selection after a refresh.
2. **Runtime adapter.** The [browser simulation](../apps/researchos-web/app.js#L832) advances six timed steps. The [Python controller](../packages/agent-runtime/researchos/orchestrator.py) executes five pre-review states and has no separate paper-analysis state. Map the UI to actual events. Add a real source adapter, a paper-analysis contract and a model backend with usage limits. Keep fixture outputs visibly separate. A private CLI can read the manifest and return a run report before a hosted service is needed.
3. **Evidence and novelty review.** Require a paper ID, document version, passage and locator for each claim. Current [contract checks](../packages/agent-runtime/researchos/contracts.py#L72) verify quotes only against stored abstracts. Store searches, dates, closest results and contradictory evidence. An incomplete search leaves novelty unresolved.
4. **Decision record.** Show input, output, evidence, errors, revision history and cost per step. Support revise, reject and approve with reviewer, timestamp and rationale. Approval applies to the exact proposal version. A local bookmark or shortlist must never authorize a compute job.

### P2 — Extend approved work into experiments and papers

- Define a protocol with baseline, dataset version, split, metric, seeds, stopping rule and spending cap. Log code revision, environment, model revision and raw outputs. Separate exploratory runs from independently reproduced results.
- Link tables and claims to immutable results. Require author sign-off before an external submission. Add project and artifact IDs to [tracker records](../apps/researchos-web/tracker.js#L16).
- Add automated browser tests for saved selection, source scope, evidence links, run resume and review decisions. [CI](../.github/workflows/deploy-amplify.yml#L30) checks JavaScript syntax but does not run the existing Node test suite.

## Acceptance scenario

Use **self-distillation for continual learning** as the first pilot. Ask whether a method improves retention at comparable new-task performance. Save both supporting and conflicting studies, record which studies actually evaluate sequential learning, and compare only compatible datasets and metrics. The output should name the closest prior work, cite each result, mark missing evidence and propose a comparison a reviewer can reject or revise. A second researcher must be able to reopen the exact evidence set and see why the decision was made. No experiment or submission should start from this pilot.

## Verification boundary

Checked 22 distinct local routes including all three hypothesis details. Tested paper search, saving and reloading, and simulation start, pause, resume and completion in an isolated browser profile. The local researcher directory was intentionally hidden. The 21 root Python tests, 10 Node tests and 6 runtime tests passed. The offline CLI recorded seven events and ended in the expected rejection. No authenticated GitHub write, external submission, live provider call, remote deployment or compute job was tested. Counts describe the local snapshot and do not establish literature completeness.
