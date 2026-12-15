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

The public-facing library selects 189 published papers in 10 areas from the local [OpenAlex](https://openalex.org/) snapshot. The original records remain in the repository for review.

## Exploring the library

Open **Overview → Areas → Efficient inference** or any other area. Switch between Overview, Surveys, Research papers and Researchers. Select a subtopic to narrow the list. Top cited shows separate lists of up to 20 surveys and 20 other research papers, followed by the remaining papers in date order. Switch to **Newest first** or **By institution** to explore the same selection. Each institutional source also has a top 20. The Papers reader combines text, topic, source, type, publication dates, survey status and citation sorting. Dates are inclusive. Month-only and year-only records match an overlapping period.

### Coverage and limitations

- `registry/openalex.json` holds 1,150 bibliographic records collected on December 14, 2026. Each links to an OpenAlex work and, where available, a DOI or landing page. Author lists longer than 12 are abbreviated. Refresh the static overlay with the catalog generator after changing the snapshot.
- The sample combines citation-sorted title searches on language models and related terms for 14 institutions with topic-specific searches and separate searches for surveys and reviews. For distillation, the search also covers teacher–student methods and named models such as TinyBERT. Related fields such as computer vision are included. Independent topic searches can add further institution matches through author affiliations.
- Institutional scope uses the OpenAlex IDs in the snapshot. Microsoft Research combines selected regional branches. A university or company match does not verify a particular lab. The OpenAlex source group holds works without a matched institution among the 14.
- The generator matches works against `registry/publications.json` by OpenAlex ID and landing URL. It requires an unretracted published journal or conference version and excludes repositories, preprints, reports and unverified records. Published versions missing from this sample can be absent.
- Within each area, the generator ranks authors by OpenAlex ID separately for surveys and other research. It divides each paper’s citations equally among its identified authors and sums those shares per author. Papers need at least one author in the top 20% with a positive score, including ties. Dates and subtopics filter the results after selection. Paper order uses full citation counts. These rankings depend on sample coverage and favor older papers.
- Subtopics and survey labels are inferred from titles and may be incomplete. OpenAlex dates may be approximate. The weekly ACL workflow only creates review candidates. To include a candidate, its matching indexed record and publication evidence must pass the same selection process.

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
