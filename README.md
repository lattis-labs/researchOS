# ResearchOS

Lattis Labs' research operating system for literature intelligence, ideation, experiment design, implementation, and scientific publication.

## Monorepo

| Path | Purpose |
|---|---|
| `apps/researchos-web/` | ResearchOS dashboard and research catalog (static, no dependencies) |
| `registry/labs.json` | Fourteen academic and industry lab sources |
| `registry/lab-papers.json` | Fifteen source-linked recent research records and provenance |
| `registry/acl-papers.json` | Reviewed ACL long papers added through the scan process |
| `scripts/scan_acl.py` | ACL Anthology XML scanner and review report |
| `apps/researchos-web/map.js` | Home page: the interactive paper map |
| `apps/researchos-web/community.js` | Sharing, WhatsApp and GitHub discussions. Set the repository, WhatsApp group invite and public site address at the top |
| `apps/researchos-web/team.js` | Team researcher profiles: papers, ideas and reading, from OpenAlex records and papers the team shared |
| `apps/researchos-web/tracker.js` | Planned submissions and the submission tracker, stored as GitHub issues |
| `apps/researchos-web/table.js` | Sortable paper table for the Papers page and area tabs |
| `apps/researchos-web/explain.js` | Plain-language introductions and demos for each research area |
| `apps/researchos-web/reviewers.js` | Open calls for reviewers, maintained by hand from official pages |
| `apps/researchos-web/venues.js` | Conference deadlines for the Where to submit page, maintained by hand from official calls |
| `packages/agent-runtime/` | Python reference implementation of the orchestrator and test fixtures |
| `scripts/sync_lab_catalog.py` | Regenerates the frontend catalog from registry JSON |
| `docs/architecture.md` | Research atlas architecture |

The default A* view in Papers combines 247 records from the local [OpenAlex](https://openalex.org/) snapshot and 1,706 proceedings records. Six shared publications appear once, giving 1,947 distinct papers. The map uses a ranked subset of 113. **Original library** keeps all 741 previously published records, including journals and other conference tracks. **Saved** includes bookmarks from both views. The A* view requires a matching published conference record, a venue-specific URL or DOI and relevance to language models, related methods or selected foundational work. **Discovery** filters Papers to the proceedings sample. The area rules in `scripts/research_areas.py` match up to two areas from the title. For proceedings with no title match, they check for a specific method in an author statement in the stored abstract. Unmatched records stay in the private review queue. Labels are inferred and may miss work with unusual terminology. The [ICORE 2026](https://portal.core.edu.au/conf-ranks/) A* allowlist covers ACL, EMNLP, ICML, ICLR, NeurIPS, AAAI, IJCAI and SIGIR. Venue rank does not assess individual results.

The proceedings records come from a partial sample of ACL long papers and ICML proceedings. Run `python3 scripts/export_workflow.py` with the intelligence dependencies installed after generating the SQL inventory and discovery report. The export checks source identifiers against publication links, compares metadata with SQL and recomputes clusters on eligible papers. The UI shows abstract excerpts. The local database retains other candidates for review.

## Local research inventory

Run from the repository root with Python 3.11+ and Node.js 18+. No API keys or running database service are needed.

```sh
python3 scripts/inventory.py sync
python3 scripts/inventory.py report
python3 scripts/inventory.py --as-of 2026-12-15 report
```

Open `research-inventory/index.html` for the ranked area overview, conference publications and individual idea pages. The JSON report includes the same data. Both the generated pages and `research.db` are local and ignored by Git. Back up the database to preserve local proposals. To isolate another inventory, supply both `--db PATH` and `--out DIRECTORY` before the command.

Sync reads the checked-in OpenAlex and publication registries through the existing published-library filter. Each area counts distinct publications between the snapshot date and six calendar months earlier, inclusive. A paper can appear in several areas. The conference section uses indexed proceedings publication dates. Coverage reflects the local sample. Sync does not fetch live data.

Curated method summaries come from the original dashboard and reviewed ACL records. Editorial proposals include the dashboard ideas and SDFT studies. These records retain their source links independently of the ranked map. They span all dates and do not add to the publication counts.

To register an unreviewed proposal, replace the example fields with your study. Repeat `--paper` for multiple sources. Choose `team` or `generated` for the origin.

```sh
python3 scripts/inventory.py add replay-pilot --origin team --area continual-learning \
  --paper oa-W7125915072 --title "Replay allocation pilot" \
  --hypothesis "Balanced replay reduces forgetting across domains" \
  --baseline "Uniform replay at equal tokens" --metric "Mean held-out accuracy change"
```

The add command regenerates the pages. Repeated syncs preserve local proposals and mark removed source papers as archived. The repository skills `$researchos-discovery` and `$researchos-ideas` cover reporting and proposal registration. Use `$researchos-workflow` for scientific critique and experiment planning.

## Automated discovery

Run `python3 scripts/run_discovery.py` from the root. The first scan initializes an empty inventory. Existing inventories retain their reviewed snapshot and local ideas. Open `research-inventory/discovery.html` for the searchable review queue or read `research-inventory/discovery.json`. The inventory index links to the queue. No scan publishes records or rewrites the registry.

The default window runs from six calendar months ago through today in UTC. Use `--as-of YYYY-MM-DD` for another end date. Conference feeds collect all subjects for private review. Daily search feeds retain the LLM or large language model text filter. Topic suggestions never decide which conference records enter SQL.

To isolate a conference scan from the main inventory, run the following command from the project root. Use a fresh cache directory for each live capture.

```sh
python3 scripts/run_discovery.py --conferences-only --db research-inventory/phase1/research.db --out research-inventory/phase1/review --save research-inventory/phase1/cache
```

Open `research-inventory/phase1/review/discovery.html` to see feed status, record counts and abstract availability. To reproduce a run offline, replace `--save` with `--replay` and supply the original `--as-of` date. Use `--sources` instead of `--conferences-only` to retry specific feeds.

| Source flag | Scope |
|---|---|
| openalex | Recent work metadata, excluding retracted records. Optional OPENALEX_API_KEY |
| semantic | Semantic Scholar search with publication dates. Optional S2_API_KEY |
| arxiv | Title search by submission date, labeled preprint |
| acl, emnlp | ACL long and short papers and EMNLP main papers from annual Anthology XML. Publication months overlapping the window qualify |
| pmlr | Matching ICML volumes with separate publication and event dates. Abstracts joined by exact paper URL from the publisher’s bulk bibliography when available |
| openreview | ICLR conference notes by edition and publication timestamp. Venue listings remain provisional |
| neurips, aaai, sigir, ijcai | OpenAlex candidates by venue source ID and publication date. Index coverage can be sparse. Track and acceptance require independent verification |

Daily search APIs sample one page with a default limit of 50 and a maximum of 100. Conference pagination checks the reported total and rejects duplicate IDs. Previously collected pages survive an interrupted feed. A complete run means the requested feeds were processed within their scope. An empty index response does not establish that a venue published zero papers. Confirm deadlines, authorship and scientific claims against primary sources.

To replay a scan, use a fresh private directory and retain the same date, sources and limit.

```sh
python3 scripts/run_discovery.py --as-of 2026-12-15 --sources acl pmlr --save /tmp/researchos-scan
python3 scripts/run_discovery.py --as-of 2026-12-15 --sources acl pmlr --replay /tmp/researchos-scan
```

The command exits 0 on success, 2 on partial coverage and 1 when every feed fails. Inspect discovery_sources for source errors and limits. Each run keeps a separate SQL snapshot. Join discovery_papers to discovery_runs by run_id and restrict queries to one run. Within a run, exact source URLs and DOI matches link records. Title-only collisions require review. A name alone never merges authors. Keyword labels and abstract sentences in paper_contributions are suggestions. The monthly counts describe sampled proceedings and cannot establish novelty or research gaps.

The Research discovery workflow in GitHub Actions schedules daily searches, a full Monday scan and a monthly conference coverage report. Each job uploads its own HTML and JSON review artifact, including partial results, for 35 days. Jobs use temporary databases and do not update a developer's local research.db. Store optional API keys in environment variables or repository secrets. Scheduled jobs require the workflow on the default branch.

## Ideation in the web app

In [Research ideas](http://localhost:8000/#inventory), choose the research area, subtopic and source paper. The Ideas link in Research Areas also carries the active subtopic. Review the candidate passages against the linked PDF before selecting **Generate ideas**. The app adapts three local experiment patterns to the selected area and paper. It uses text cues in the passage to choose an experimental variable, with a suggested deployment scenario as a fallback. The resulting studies cover resource allocation, monitoring for distribution shifts and customer adaptation. Check that the proposed conditions fit the source task. Venue links illustrate scope and may refer to earlier calls.

Use `python3 scripts/export_idea_evidence.py` after refreshing the full-text inventory and gap decisions. This updates the frontend evidence file with public paper metadata, selected excerpts and prior-work notes where available. Full PDFs and private drafts stay separate. A missing subtopic match produces an empty state. No language model or network call is needed to generate the study designs.

The existing library contains six proposals based on twelve ACL papers. Each page compares evidence from the papers, states a question and proposes an experiment, competing explanation and target venue. Candidate matches from other titles in the library help guide a prior-work search. The proposals are hypotheses, and their novelty and venue suitability require review.

[Paper inventory](http://localhost:8000/#inventory?view=papers) shows author excerpts and links to the publications. Combine one or two papers in a draft. **Suggest a starting point** fills empty fields only for a curated pair with both source records present. Other pairs support manual proposals.

[My drafts](http://localhost:8000/#drafts) stores drafts and pilot results in this browser. **Plan experiment** copies the protocol, measures and paper links into an independent plan. A pilot reward is the proposed rate minus the baseline rate in percentage points. If the protected rate falls, cap the reward at zero. The user supplies matched runs and uncertainty notes. These measurements are self-reported and do not predict acceptance. Revising a draft separates the previous pilot from the current hypothesis.

## Semantic relevance review

Run the optional semantic stage against a discovery database. Use an isolated environment to avoid conflicts with other machine learning packages. The first uncached run needs the pinned MiniLM weights locally or access to download them.

```sh
python3 -m venv research-inventory/semantic-env
research-inventory/semantic-env/bin/python -m pip install -r scripts/requirements-relevance.txt
research-inventory/semantic-env/bin/python scripts/relevance.py --db research-inventory/phase1/research.db --out research-inventory/phase1/review
```

The command selects the latest nonempty run. Use `--run ID` for a specific snapshot or add `--relevance` to `scripts/run_discovery.py` in the same environment. Open `relevance.html` for the ranked queue or read `relevance.json`. Compare the run ID with the discovery report. The keyword comparison uses the full title and abstract and the daily LLM filter.

MiniLM encodes the first 160 tokens of each title and abstract combined. Each vector is compared to ten area descriptions and nine adjacent subjects. The initial review thresholds require cosine similarity of at least 0.56 and a lead of 0.10 over the closest adjacent subject. A second area within 0.04 of the best match may also qualify. These are exploratory thresholds and need evaluation against human judgments. Scores are similarities, not probabilities.

Only proceedings records with abstracts and no duplicate flag can reach the review queue. Other decisions remain in `semantic_scores` joined to `discovery_papers` by paper ID. Reruns replace the suggestions for those papers. The `semantic_vectors` cache stores one float32 score per research area and the strongest background score. With ten areas this takes 44 bytes per paper, down from 1,536 bytes for a full vector, excluding SQLite overhead. All 19 reference embeddings stay available. Each run recalculates matches, thresholds and verification decisions from these scores.

Running the semantic stage converts full paper vectors for processed documents into compact scores in a transaction. Keep a copy of the original database if you need arbitrary vector searches. Changing the model, token limit, areas or reference descriptions requires encoding the affected documents again. SQLite can reuse the freed pages, so the file may retain its previous size. The stage leaves reviewed labels and the public catalog unchanged.

## Full-text evidence review

After semantic ranking, use Python 3.11+, Poppler’s `pdftotext` and `curl`. The scored inventory opens read-only. Run the entire shortlist and check the resulting evidence with these commands.

```sh
python3 scripts/paper_text.py --db research-inventory/phase2/compact.db --out research-inventory/phase3 --all --fetch
python3 scripts/audit_evidence.py --out research-inventory/phase3 --reparse
```

Use `--run ID` for a specific discovery run. Replace `--all` with `--limit 20` for a pilot. The limit counts candidates attempted. Use a separate output directory to preserve a prior report. Omit `--fetch` for offline replay. Use `--fetch-only` to populate the PDF cache before extraction. Up to six concurrent downloads use bounded retries, temporary files and a 50 MiB limit. Complete local PDFs are reused. An interrupted download can be retried by rerunning the command.

Only supported ACL, EMNLP and ICML volume 306 links with matching provenance qualify. Missing, incomplete, unreadable and title-mismatched PDFs are excluded. The first page must contain the normalized title. Later pages need at least 180 words of three or more Latin letters in total. Scans without a text layer may be missed. No OCR runs.

### Inspect the evidence

Open `evidence.html` to search titles and passages or filter by suggested research area, field and selection status. Keep the sibling `pdfs` directory for links. The eight fields cover the problem, existing methods, proposed method, experimental setup, comparisons, findings, limitations and future work. A paper can have missing fields. In particular, a missing limitation does not imply a research gap.

- `evidence.json` contains the active papers, missing fields, selection routes and coverage. Each excerpt records a one-based PDF page, a zero-based character offset, length and nearby heading. Detected measurements in comparison and findings passages require an explicit table or figure reference.
- `exclusions.json` records skipped IDs and reasons separately. The discovery inventory is unchanged.
- `text.db` stores the current `active_papers`, `paper_profiles` and `evidence_fields` joined by `paper_id`. Join `active_papers.document_key` to `documents.key` to read zlib-compressed UTF-8 JSON page arrays. Documents and candidate offsets are cached by PDF digest and parser version. Earlier cache entries can remain after exclusion.
- The audit checks hashes, SQL records, page offsets and exported excerpts. Add `--reparse` to compare every cached page with a fresh extraction. This checks text fidelity. Headings, field labels, column order and numbers still need scientific review against the PDF.

### Optional local tie breaking

The default uses rules and cached decisions without loading a model. For close calls on problems, methods, findings and limitations, install `scripts/requirements-judge.txt` and cache the pinned Qwen2.5 1.5B Instruct revision specified in `scripts/evidence_selector.py`. Add `--model-budget 12` to permit at most 12 new local selections. Each call scores the two existing passages and an abstention option in a single forward pass. The selector cannot write new evidence. It stores choices in `passage_choices` by prompt and model revision. Remaining ties use a deterministic candidate flagged for review.

## Full-text knowledge graph

Run this after full-text processing, using the same output folder and the Python environment with `scripts/requirements-relevance.txt` installed. The pinned MiniLM weights must be available for uncached passages. The graph can run offline with a populated model cache.

```sh
HF_HUB_OFFLINE=1 python3 scripts/paper_graph.py --out research-inventory/phase3
```

Open `graph.html` locally. Filter by focus area or connection, search for a paper or benchmark and choose a neighbor to compare source pages. The area filter applies to the focus paper so connections across areas remain visible. The graph retains isolated papers. Keep the sibling `pdfs` folder for page links. Rebuild after updating the evidence inventory.

- The builder checks PDF hashes and evidence offsets against the full-text SQL snapshot. Use `audit_evidence.py --reparse` for a fresh text comparison.
- `graph.db` stores papers, suggested areas, passages, named benchmark mentions and typed links. Each endpoint references a paper and evidence field. `graph.json` is the portable snapshot.
- Passage embeddings are cached separately from the relevance scores. Comparing arbitrary excerpts requires full vectors. MiniLM processes the first 160 tokens of the normalized passage. The report preserves the original text.
- Cosine comparisons run in blocks of 64. The builder considers the nearest 12 candidates for each field pairing and keeps up to three qualifying neighbors per source before merging symmetric links. Similarity must reach 0.58 with one shared distinctive term or 0.52 with two. These exploratory thresholds require human review. Generic and high-frequency terms are omitted.
- Benchmark links use a curated name list in setup, comparison and findings passages. A shared name does not establish identical tasks or evaluation settings. Multiple links can connect the same paper pair.
- Research leads point from a limitation or proposed future work to another paper’s method. Check whether that method already addresses the issue. Direction checks require similar findings, a shared named benchmark, one matching metric and opposite directional language. These are prompts to check experimental conditions. No flag means the available evidence did not trigger the rule.

To review leads with no tied passage selections, run this query against `graph.db`.

```sql
SELECT l.source, l.target, l.score, a.page, a.passage, b.page, b.passage
FROM links l
JOIN evidence a ON a.paper=l.source AND a.field=l.left_field
JOIN evidence b ON b.paper=l.target AND b.field=l.right_field
WHERE l.kind='lead' AND l.tied=0
ORDER BY l.score DESC;
```

## Research gap review

Run `python3 scripts/gap_review.py --out research-inventory/phase3` in the graph environment and open `gaps.html`. This local screening step groups all graph leads that cite the same source paper and field. A single passage may contain several questions. The screen reuses stored vectors and compares each passage with other papers’ indexed methods and findings. It keeps all linked methods and the three closest available findings. A linked paper with finding similarity of at least 0.50 triggers an overlap check. Similarity cannot close a question.

Review priority uses three rough signals, each worth up to two points. Recurrence counts other same-field passages at or above 0.60 similarity. Feasibility counts whether the source has an experimental setup and a comparison. Evidence counts an untied source passage and at least one untied link. These signals help order reading. Actual impact, experimental cost and novelty require further investigation, including work outside this inventory.

A reviewer can move a question to **resolved** after checking both full texts. Put an optional `resolutions.json` object in the output folder keyed by the question ID from `gaps.json`. Each value needs the reviewer name in `reviewer`, the exact source passage in `question`, the other paper’s numeric `prior_id`, its exact indexed finding in `result`, its PDF `page`, and both hashes in `source_sha256` and `prior_sha256` from `evidence.json`. Record the comparison in `same_question`, `comparable_conditions` and `metric_and_result`. Run the command again. The program checks the references and requires the explanations. A human must judge their scientific validity. Changed evidence fails validation. Removing a decision and rerunning reopens the question. No papers or graph links are deleted.

## External prior work review

Run `python3 scripts/novelty_review.py` to replay the research in `registry/novelty-review.json` against the local Phase 3 gap and evidence reports. Open `research-inventory/phase3/novelty.html` to compare original passages with external sources. Use the overlap checkbox to inspect the local flags. The JSON export contains the comparisons and their search terms.

The registry records one selected external study per source passage. The review used primary publication pages and arXiv abstracts, plus selected PDF checks. An arXiv link establishes access to a manuscript. Publication status and retractions require separate verification. Search coverage is limited. No external paper enters the public inventory through this step.

The command replays the recorded search without network or model calls. A new question, changed passage or changed PDF requires a fresh review record. Use `--out` for a different directory containing the same snapshot. The screen cannot close a question. Reviewed decisions stay in the local gap workflow.

## Research intelligence

Install the optional analysis dependencies in your Python environment and analyze the most recent successful or partial run containing proceedings. The analysis works offline.

```sh
python3 -m pip install -r scripts/requirements-intelligence.txt
python3 scripts/intelligence.py
```

Open `research-inventory/intelligence.html` to filter by cluster, research area, title, idea or candidate question. The standalone JSON is in `research-inventory/intelligence.json`. Use `--run ID` to select an earlier run, `--clusters N` to override the automatic cluster count, or `--db PATH --out DIRECTORY` for a separate inventory. Compare the displayed run ID with the discovery report because a daily run may have no proceedings.

For a fresh scan and analysis together, run `python3 scripts/run_discovery.py --intelligence`. The weekly and manual discovery jobs use this mode. Monthly ingestion skips clustering. A run without eligible proceedings skips analysis. The base discovery CLI still works without the analysis dependencies.

- **Scope.** Proceedings across all subjects without possible duplicate flags enter the analysis. Preprints and unverified candidates stay in discovery. Each run has its own vocabulary, title vectors and cluster IDs.
- **Grouping.** TF-IDF on title words and pairs, truncated SVD and normalized vectors provide local latent semantic analysis. K-means groups titles and cosine similarity suggests related work. Keywords summarize clusters. The model uses titles consistently because some sources omit abstracts.
- **Evidence.** Extraction captures the first matching proposal sentence in an abstract. A candidate question additionally requires an uncertainty cue, similar titles and overlapping terms in two abstract passages. Review both sources, including their results, before drawing conclusions. A paper may already resolve the question raised in its introduction.
- **Trends.** Compare cluster shares within a conference only when both halves of the window contain papers. Month-only records at interval boundaries are excluded. Publication timing can reflect batch releases.
- **Persistence.** Reruns replace only that run's derived rows in research_clusters, paper_embeddings, extracted_ideas and gap_candidates. Vectors use little-endian float32. The reviewed catalog and team proposals remain separate.

## From research questions to proposals

Intelligence analysis also prepares `research-inventory/proposal-input.json`. It includes the two source abstracts, matching passages, stable gap IDs, inventory titles and required proposal fields. Use `python3 scripts/proposals.py --run 2` to rebuild the packet for a specific run. Omit the run option to select the latest analyzed snapshot.

Use `$researchos-ideation` in Codex to select promising questions, check primary papers, look for counterexamples and draft proposals. The scheduled job prepares inputs only. Drafting happens in the agent session. No model endpoint or API key is required by the import command.

```sh
python3 scripts/proposals.py --import-drafts research-inventory/drafts.json
```

Use `registry/proposal-pilots.json` as a format example. These three pilot proposals reference the matching December 2026 ACL and ICML analysis. A new scan may lack those exact pairs. Only import proposals that correspond to the chosen snapshot.

The importer validates the scientist contract and both abstract excerpts. It rejects missing evidence, unknown gap IDs, duplicate titles and conflicting slugs. The entire batch rolls back on error. Each accepted draft gets a study page in the inventory, linked to its original discovery records. Rebuilding clusters preserves those links. A new version needs a different slug.

The local review ranks up to five candidate matches across active catalog titles, the selected discovery run and inventory ideas. It weights uncommon terms and two-word phrases, with additional context from the source titles. Scores of 0.30 or more flag potential overlap for review. This is a heuristic threshold. Lower scores leave novelty unverified. URLs supplied by the drafting agent still require independent review. No proposal is approved for execution automatically.

## Experiment design and independent review

Use `$researchos-experiments` to specify the intervention, matched controls, split, uncertainty calculation, stopping rule, artifacts and remaining choices. The default file `registry/experiment-plans.json` assumes the three pilot proposals have already been imported. For another selection supply `--plans PATH` with a JSON object keyed by registered study IDs.

```sh
python3 scripts/experiment_review.py prepare
python3 -m pip install -r scripts/requirements-judge.txt
python3 scripts/experiment_review.py judge
```

Preparation requires only the standard library. The judge command uses locally cached safetensors and chat tokenizers for Qwen/Qwen2.5-1.5B-Instruct and meta-llama/Llama-3.2-1B-Instruct. Use `--models` for other compatible local checkpoints. No weights are downloaded. Checkpoints must support a dynamic KV cache, single-token digits and CPU inference. Each completed rating is saved independently so the same command can resume after interruption. Use distinct model identifiers for distinct revisions.

Open `research-inventory/reviews.html` or inspect `reviews.json`. The seven criteria are scored by selecting the highest-logit digit from 0 through 4 for each question. Each judge sees the same protocol and evidence without access to the other judge's ratings. Weighted totals, ranges and questions for low scores are calculated from the rubric. Codex design notes in registry/protocol-review-notes.json are separate from the model scores. These small models are uncalibrated. Use `$researchos-judge` to interpret disagreement and check the evidence.

A plan version hashes the proposal, protocol, rubric, source evidence and prior-work matches. Changing those inputs creates a new version. Reviews and decisions remain attached to the original. The initial review rules require two distinct checkpoints, at least 85/100 from each judge, no criterion below 3/4, and a calibration check that blocks flat ratings. A human must also resolve novelty, methodological issues and open protocol choices before attesting to a scientific check.

The local CLI actions `check`, `approve` and `reject` require the full current `--version` fingerprint, `--actor` and `--reason`. A check records a named scientific attestation. Approval requires review-ready state. A rejection or approval closes that version. Actor names are self-reported and the CLI provides no identity authentication. These actions only record local decisions. They never create tickets, start training or submit work.

## Exploring the library

Click a title on Papers to preview it in place. Use the arrow keys or J and K to browse the filtered results. Escape returns to the list. Bookmarks are stored in this browser. Open the full reader to see related papers and source information.

Run `python3 scripts/sync_paper_details.py` after regenerating the catalog to refresh OpenAlex abstract excerpts and open-access links. Previews match the OpenAlex ID and DOI or the recorded publication URL. Publisher access conditions vary. Direct PDF links are sourced from OpenAlex or ACL Anthology and may lead to a different version of the publication.

On **Papers**, combine venue, area, citation threshold, publication date and saved status. Missing citation counts appear as a dash and sort after known values in either direction. Combine keywords in any order, such as `retrieval 2026`. The year shortcuts replace the custom date range and preserve other filters.

Open **Areas** and search by name or subtopic, such as RAG. Select a card heading to explore the area, or a count to open its surveys or research papers directly. Expand **How it works** for an interactive example. Switch between Overview, Surveys and Research papers. The Researchers tab is hidden on localhost. Select a subtopic to narrow the list. Top cited shows separate lists of up to 20 surveys and 20 other research papers, followed by the remaining papers in date order. Switch to **Newest first** or **By institution** to explore the same selection. Each institutional source also has a top 20. The Papers reader combines text, topic, source, type, publication dates, survey status and citation sorting. Dates are inclusive. Month-only and year-only records match an overlapping period.

### Models

[Models](http://localhost:8000/#models) combines Requesty chat endpoints, public Hugging Face repositories from Qwen and OpenAI, and the Alibaba, OpenAI and Gemini provider directories. Refresh with `python3 scripts/sync_models.py`. Entries use a lab and case-insensitive model ID. Repository variants, historical IDs and aliases can be separate entries. Search, filters and sorting apply across the entire catalog before pagination. Filter by lab to choose the model developer and by provider to choose who serves it. The first matching endpoint has the lowest base input price. Expand the row for other endpoints. Prices exclude fees and volume tiers. Safetensors totals describe stored weights and may include additional modules. A size from the model name is marked ≈ when metadata is absent or differs by over 10%.

The links in the References column open its Hugging Face card and files, provider documentation, architecture notes and Requesty directory when available. Paper links come from arXiv tags on the repository and may refer to related methods or datasets. Model families compares the curated architecture and size data separately.

### Continual learning

[Self-distillation for continual learning](http://localhost:8000/#topics/continual-learning?subtopic=Self-distillation) includes an editorial reading guide, and links to eligible conference papers. Search for `SDFT` to find the ICML paper. The guide is independent of the citation ranking. The 2026-12-15 review checked searches for self-distillation, continual pre-training, incremental learning and knowledge distillation. When the indexed DOI points to arXiv, the published venue record supplies the landing page and the original DOI is retained for matching.

### Coverage and limitations

- `registry/openalex.json` holds 1,202 bibliographic records collected on December 14–15, 2026. Each links to an OpenAlex work and, where available, a DOI or landing page. Author lists longer than 12 are abbreviated. Refresh the static overlay with the catalog generator after changing the snapshot.
- The sample combines citation-sorted title searches on language models and related terms for 14 institutions with topic-specific searches and separate searches for surveys and reviews. For distillation, the search also covers teacher–student methods and named models such as TinyBERT. Related fields such as computer vision are included. Independent topic searches can add further institution matches through author affiliations.
- Institutional scope uses the OpenAlex IDs in the snapshot. Microsoft Research combines selected regional branches. A university or company match does not verify a particular lab. The OpenAlex source group holds works without a matched institution among the 14.
- The generator matches works against `registry/publications.json` by OpenAlex ID and landing URL. It requires an unretracted published A* conference version and excludes repositories, preprints, reports and unverified records. Published versions missing from this sample can be absent.
- Within each area, the generator ranks authors by OpenAlex ID separately for surveys and other research. It divides each paper’s citations equally among its identified authors and sums those shares per author. For the map and researcher views, papers need at least one author in the top 20% with a positive score, including ties. Dates and subtopics filter the results after selection. Paper order uses full citation counts. These rankings depend on sample coverage and favor older papers.
- Subtopics and survey labels are inferred from titles and may be incomplete. OpenAlex dates may be approximate. The weekly ACL workflow only creates review candidates. To include a candidate, its matching indexed record and publication evidence must pass the same selection process.

## Discover research before creating a project

Start the project server below and open [Discover](http://localhost:8010/#discover). Compare annual publication volume or the change in area share across ACL long and short papers, EMNLP main papers and ICML proceedings. Each conference has equal weight in the share calculation. These counts cover a defined sample of venues, not the whole field. Area rules can assign multiple labels. Extra abstract matches and existing catalog labels extend the reading list without changing the trend comparison.

Select 2–15 papers across pages or use **Compare page**. Use the PDF analysis button to fetch missing full text for the selection or the current page. Each comparison saves a snapshot in the local project database. Choose a shared concept to inspect its supporting abstracts, then compare source passages side by side. A rule-based search proposes tests from page-linked limitations or future work and a related method. It checks condition keywords in local abstracts and flags source overlap. Review the full protocols, related work and resource requirements before treating a question as novel or feasible. Open **Saved comparisons** to revisit a snapshot.

The paired index uses the local 2026 discovery database and official 2025 proceedings. After preparing a complete 2026 discovery run with ACL, EMNLP and PMLR as described above, run the commands below. The first command rebuilds the index. It reuses the phase 3 evidence snapshot when available. The last two commands fetch citation counts by exact DOI or ICML proceedings URL. Counts are snapshots. Missing counts stay unknown.

```sh
python3 scripts/build_discovery.py --fetch
python3 scripts/discovery_citations.py
python3 scripts/discovery_citations.py --icml
```

Reload after a refresh. Pick an area and subtopic or search all proceedings by title and author. **Analyze full PDF** fetches the publisher PDF and uses `pdftotext` from Poppler to extract page-linked candidate passages. Review the original before citing a passage. Page batches are sequential and can be stopped between papers. PDF files remain in the local discovery cache. Rebuilding the index resets on-demand extraction flags. Source files and project records are independent.

**Explore a research idea** shows a proposed stress test, matching papers and feasibility checks. Choose a comparator to include it as a second source. **Use as draft** opens the editable plan. Saving it creates a project. Local keyword matches and extracted sentences cannot verify novelty or the validity of a comparison.

## Persistent projects

From the repository root, run `python3 apps/researchos-server/server.py` with Python 3.11+.
Open [Projects](http://localhost:8010/#projects). The server binds to loopback. It is a single-owner workspace.
People with access to the same local server share the database. For a second device with existing SSH access,
forward the same port with `ssh -N -L 8010:127.0.0.1:8010 user@your-host` and open localhost on that device.
Refresh to retrieve changes from another device. Keep the server private.

For a first walkthrough, open [Self-distillation](http://localhost:8010/#discover?area=continual-learning&sub=Self-distillation), open **More options** and choose **Compare page**, inspect the evidence, then select **Draft this idea**. Choose **Save and review** to open the project. Select **Run review**, then **Revise draft** or **Prepare experiment**. Resolve the open checks before running an experiment externally. **Projects → Next actions** shows outstanding tasks across projects. Each new draft or standalone experiment creates a project. Experiments created from a draft join its project.
Paper references use catalog IDs, proceedings keys or evidence IDs. The project keeps the reference when
a paper drops out of the catalog. Pipeline flags missing sources. Pilot measurements, protocol changes,
results and attached run logs are stored with the project. GitHub issues remain separate.

### Run research from Discover

In the local workspace, select 2–15 papers across filters or leave the selection empty to use the first five matches in the current sort order. **Compare page** and **Compare selected** use existing excerpts. **Run Research** also fetches missing PDFs, ranks questions by evidence coverage and checks up to two eligible questions against OpenAlex, Semantic Scholar and arXiv. Those services receive a query derived from shared terms and the proposed test. Treat matches as leads and check each source before making a novelty claim.

Open **Saved research** to follow a run or reopen a report. One run can execute at a time. Closing the tab leaves the server working. Restarting the server marks unfinished runs as interrupted and offers a retry. A missing PDF can limit the evidence available for a question. The report flags unavailable searches and distinguishes rule-based suggestions from model output.

For offline hypothesis generation, set `RESEARCHOS_MODEL_PYTHON` to a Python executable with the dependencies in `scripts/requirements-judge.txt`. The worker defaults to the server interpreter and requires the Qwen weights at the revision in `scripts/evidence_selector.py` to be cached locally. The local worker uses cached decoding with mixed precision on Apple GPUs and bfloat16 on CPU. The Apple GPU path was tested with PyTorch 2.8 and Transformers 4.53.3. CPU inference may exceed the time limit on memory-constrained machines. On macOS and Linux, workers sharing a checkout load the model one at a time to limit memory use. The six-minute limit includes any time waiting for another worker. If inference fails, the report retains rule-based hypotheses. See the [self-distillation validation notes](docs/self-distillation-validation.md) for a real example of a comparison that needs revision.

Review the source excerpts, proposed test and objections before selecting **Accept for drafting**. This opens an editable draft with both papers. Saving the draft creates a project. Pilot scoring remains optional and requires both a primary measure and a measure to protect.

### Review a saved project

Open a project, choose its draft or experiment, then click **Run review**. The server reads the latest completed discovery snapshot from `research-inventory/phase2/compact.db`. Use `--inventory PATH` to select another local inventory with research topics and full abstracts. This database is local and excluded from Git.

Discovery resolves the source IDs and ranks up to four related titles by shared terms, phrases and topics. Literature analysis extracts sentences from abstracts. Ideation suggests a topic-specific stress test. The critic checks the proposal and flags missing protocol details. These are deterministic local rules. They do not call a model, verify novelty, run training or approve work. In this mode, the critic always asks for revision. Missing source abstracts block the review.

Review events are stored against the selected revision in SQLite. Open a draft review’s **Ideation** section to copy the proposed test into a new experiment for editing. Previous reviews remain visible when the draft changes. The JSON export excludes agent runs. Use a SQLite backup to keep them.

### Move a browser workspace

1. Start the static site below. Open [Pipeline](http://localhost:8000/#pipeline) using the original browser profile and hostname. If you used 127.0.0.1, use that address again.
2. Choose **Export browser records**. Keep this private JSON file until you have verified the migration.
3. On [Projects](http://localhost:8010/#projects), select **Import records**. Review the records and log files. The original browser storage remains intact.
4. Repeat imports of identical revisions are safe. A conflicting ID or missing parent cancels the entire import. Requests have a 64 MiB limit. Browser preferences, saved paper bookmarks, authentication and simulation state stay in the browser.

### History and recovery

Open **Projects** and choose the project, then scroll to **Project records**. Open **History** and expand a revision to restore it as a new revision. A concurrent change requires a reload before saving again.
The JSON export contains the latest state. For a backup that retains the complete revision history, use SQLite's online backup from the host.

```sh
sqlite3 "$HOME/.researchos/projects.db" ".backup 'projects-backup.db'"
python3 apps/researchos-server/server.py --port 8012 --db projects-backup.db
```

Open [the backup workspace](http://localhost:8012/#projects) to verify it. Keep database files outside the web directory. Store backups privately.

## Start locally in browser-only mode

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

The Models page uses a local snapshot. It does not call the Python runtime or run model inference. The runtime uses fictional fixtures and scripted responses. Neither has performed real experiments or autonomous research. No secrets or hosting identity are included.

## ACL review workflow

Run from the repository root with Python 3.12.

```bash
python -m unittest discover -s tests -v
python scripts/scan_acl.py
# Alternatively, replay a saved ACL Anthology XML file
python scripts/scan_acl.py --xml 2026.acl.xml --as-of 2026-12-14
```

The read-only GitHub Actions workflow runs manually or Mondays at 09:17 UTC once on the default branch. Download the `acl-review` artifact or inspect the local `acl-review.json`. Download and parsing failures produce a failed report and nonzero exit. A scan never writes to the catalog.

Each run reads one annual ACL long-paper volume (prior year through May, current year from June). It counts proceedings in the scan month and five preceding calendar months. This is a month-level publication proxy. The scanner checks ACL identifier and DOI consistency and looks for “LLM” or “large language model” in titles or abstracts, including plural forms. It skips known canonical URLs and holds matching normalized titles for review. Unreviewed entries can recur on later scans. Title-based topic suggestions may be incomplete.

1. Check the original ACL page, author list, DOI and proceedings month. Resolve potential duplicates, including alternate titles and preprints, against the library.
2. Copy selected candidate objects into `registry/acl-papers.json`. Confirm the topic IDs and add original `summary`, `question` and `method` text grounded in the abstract. See the [OctoTools record](https://aclanthology.org/2026.acl-long.1/) for the first example.
3. Run `python scripts/sync_lab_catalog.py`, inspect the paper and topic pages locally, and submit both the registry and generated `lab-data.js` for review before publication.

## Next implementation

1. Extend the ACL scanner to additional venues, cross-source identifier matching and persistent review decisions.
2. Generate paper intelligence, topic clusters, and evidence-backed research-gap dossiers.
3. Connect the live agent runtime to the UI and shared persistent state.
4. Implement human-approved experiment execution, reproducibility auditing and manuscript preparation.

## Deployment

[ResearchOS CI and deployment](.github/workflows/deploy-amplify.yml) checks pull requests to main and retests each merge. Follow the [Amplify setup guide](docs/amplify-actions.md) to enable production uploads after tests pass.
