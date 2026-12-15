# LLM Research Atlas — Phase 1 architecture
Design decision: GitHub is the source of truth. A generated static site replaces a backend and database for the first release.

## Scope
A curated rolling six-month corpus of LLM research with verified publication status, one canonical record per paper, source provenance, hierarchical research topics, paper-level contribution explanations, and clearly labeled candidate research ideas. Initially June 14–December 14, 2026. Older records may remain in history and be referenced in novelty searches; they do not count in the recent-window ranking.
No claim of exhaustive coverage. Show the exact sources, dates, records fetched, exclusions and failed sources. Do not present arXiv or lab preprints as accepted papers.

## Architecture
Source connectors -> weekly/manual orchestrator -> Scout / metadata normalization -> Paper Intelligence -> Topic Intelligence -> Ideation -> validation / review -> GitHub PR -> merge -> static Astro/TypeScript site built by GitHub Actions -> GitHub Pages.
Agents execute during ingestion/build maintenance, not in the browser. GitHub files are version controlled. The site gets only pre-generated static data. Keep API tokens in GitHub Actions secrets; never expose them in generated assets. A human reviews initial publication changes; later evaluate bounded automation.

## Source strategy
Primary accepted corpus: official acceptance records/proceedings for NeurIPS, ICML, ICLR, ACL, EMNLP, COLM, AAAI and MLSys as relevant and available. Use OpenReview, ACL Anthology and PMLR where applicable; distinguish main, workshop and findings tracks. Record date meaning; use the six-month acceptance date where verified, otherwise mark proceedings-date proxy. Note that not every venue necessarily falls within the current window.
Secondary lab feed: official publications from Stanford, UC Berkeley, MIT, CMU, Google DeepMind, OpenAI, Anthropic, Meta, Apple, Microsoft Research and AI2. Label publication status independently, and deduplicate against primary records.
Targeted arXiv only for topic-specific emerging work and novelty searches, with preprint badges. Link to canonical PDFs and code; avoid copying full manuscripts unless redistribution is permitted.

References to consult during implementation:
- https://docs.openreview.net/
- https://aclanthology.org/info/development/
- https://proceedings.mlr.press/
- https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages

## Agent boundaries
1. Scout: consume source config, return canonical IDs, title, authors, abstract/URL, status, date_kind/date, venue, track, lab affiliations when documented, source provenance. Deterministic dedup by identifiers, title and authors; ambiguous matches flagged.
2. Paper Intelligence: input verified paper abstract and available relevant full text; output original contribution, research question, method, evidence summary, limitation, original source link and evidence locator. If only abstract read, label. Never invent metrics, findings or limitations.
3. Topic Intelligence: classify multi-label papers into stable hierarchical topic IDs, propose new topics when evidence warrants, build counts/momentum from actual corpus rather than generated numbers. Normalize growth by source composition; distinguish accepted-only and all-source views.
4. Ideation: use selected paper limitations and near-work search to suggest follow-ups; output hypothesis, supporting paper IDs, novelty uncertainty, candidate evaluation and compute assumptions; do not claim novelty without verification. In v1 display as candidate only, not published contribution.
Quality gate (deterministic validators plus human review): check canonical IDs, date and publication status, references, duplicate records, topic IDs, evidence availability, no dangling links, unique routes, and no fabricated counts. Agent output is JSON validated against schemas. Review PR before publication.

## Repository layout
open-llm-research/
  data/
    sources.yaml                 # Registry and access settings (no secrets)
    papers/<stable-id>.json      # One canonical paper record
    topics/<topic-id>.json      # Taxonomy and descriptions
    ideas/<idea-id>.json        # Candidate proposals and evidence IDs
    scans/<scan-id>.json        # Source/date/coverage/status/cost
  content/
    papers/<stable-id>.md       # Analysis and citation pointers (authored paraphrases)
    topics/<topic-id>.md        # Topic overview and research synthesis
  schemas/                     # JSON schemas
  agents/                      # Python source, analysis, taxonomy and idea modules
  scripts/                     # Scan, normalize, generate indexes and validate
  site/                        # Astro/TypeScript frontend and styling
  .github/workflows/
    research-scan.yml           # Weekly/manual scan; staged PR
    publish.yml                # Validate, build and deploy after merge
  README.md

Generated indexes are derived artifacts, not manually maintained. For example by-topic.json and accepted-papers.json can be generated at build time. Do not duplicate paper content per topic. Each topic points to canonical paper IDs. Paper analysis records store links to source locations and analysis provenance.

## UI / routes
- / : Research Radar with search, time range, accepted/preprints toggles, topic cards, recent verified papers, coverage freshness.
- /topics/ : expandable research taxonomy and filters.
- /topics/<id>/ : overview, related subtopics, influential/recent papers, methods, verified gaps, candidate ideas, source breakdown.
- /papers/ and /papers/<id>/ : searchable catalog and detailed interpretation, authors, venue, publication status, core contribution, method, results/limitations as supported, related topics, official paper/code links, candidate follow-ups.
- /labs/ and /labs/<id>/ : published work filtered by verified affiliations/source.
- /ideas/ and /ideas/<id>/ : candidate follow-ups, mapped papers, evaluation status.
- /coverage/ : scan dates, source health, selection rules, missing data, analysis limitations.
Visual design: editorial research journal, navy/ink typography, ivory or dark slate backgrounds, blue/teal accent, clean topic cards, restrained charts, source badges, responsive layout, strong typography and accessible contrast. Actual numbers only after ingestion; empty states should say data pending.

## Seed taxonomy (not an empirical ranking)
- Learning & adaptation: continual learning, PEFT, model merging, personalization
- Post-training & alignment: SFT, preference learning, RL, reward models
- Reasoning: test-time scaling, verification, search, self-correction
- Model efficiency: distillation, routing, quantization, decoding
- Agentic intelligence: tool use, planning, memory, multi-agent learning
- Evaluation & reliability: hallucination, calibration, benchmarks, robustness
- Knowledge & retrieval: RAG, knowledge editing, long context
- Architectures & scaling: MoE, attention, efficient architectures, scaling laws

## Milestone 1 (thin vertical slice)
1. Initialize folder structure, JSON schemas, and validation.
2. Build static site with representative clearly labeled fixture records. Routing, topic index, paper page, search/filter.
3. Connect one authoritative source (ACL Anthology); pull selected six-month accepted/proceedings records with transparent date semantics and LLM scope. Add OpenReview next; then labs.
4. Generate paper analyses using cited evidence. Populate taxonomy and count unique papers. Add follow-up ideas only when grounded in actual literature.
5. Configure scan PR and Pages build/deploy. Validate data and approve first public release.

Acceptance: one real source-to-paper-to-topic-page workflow; verified publication links; no duplicates on repeat scans; website uses repository files rather than hardcoded counts; preprints separated; no pending or unverified information displayed as fact; scheduled scan visibly reports coverage.
Do not introduce a SQL database, server, Jira, compute cluster, or live browser agent at this stage. A later private research workflow can import candidate ideas as implementation tickets. Verify repo ownership, visibility and GitHub Pages eligibility before publishing.
