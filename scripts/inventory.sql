CREATE TABLE IF NOT EXISTS snapshot (
    singleton INTEGER PRIMARY KEY CHECK(singleton=1),
    as_of TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS areas (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS papers (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    url TEXT NOT NULL UNIQUE,
    venue TEXT NOT NULL,
    published TEXT NOT NULL,
    source TEXT NOT NULL CHECK(source IN ('openalex','editorial')),
    kind TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS paper_areas (
    paper_id TEXT REFERENCES papers(id),
    area_id TEXT REFERENCES areas(id),
    PRIMARY KEY(paper_id, area_id)
);
CREATE TABLE IF NOT EXISTS ideas (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    area_id TEXT NOT NULL REFERENCES areas(id),
    origin TEXT NOT NULL CHECK(origin IN ('paper','editorial','team','generated')),
    details TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS idea_papers (
    idea_id TEXT REFERENCES ideas(id) ON DELETE CASCADE,
    paper_id TEXT REFERENCES papers(id),
    PRIMARY KEY(idea_id, paper_id)
);
CREATE INDEX IF NOT EXISTS papers_window ON papers(source,active,published);
CREATE INDEX IF NOT EXISTS ideas_area ON ideas(area_id);

-- Incoming metadata is kept separate from the reviewed publication catalog.
CREATE TABLE IF NOT EXISTS discovery_runs (
    id INTEGER PRIMARY KEY,
    started TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    mode TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'running'
);
CREATE TABLE IF NOT EXISTS discovery_sources (
    run_id INTEGER REFERENCES discovery_runs,
    source TEXT NOT NULL,
    status TEXT NOT NULL,
    fetched INTEGER NOT NULL,
    included INTEGER NOT NULL,
    limited INTEGER NOT NULL,
    error TEXT,
    PRIMARY KEY(run_id,source)
);
CREATE TABLE IF NOT EXISTS conferences (
    name TEXT PRIMARY KEY
);
CREATE TABLE IF NOT EXISTS conference_editions (
    id INTEGER PRIMARY KEY,
    conference TEXT REFERENCES conferences,
    year INTEGER NOT NULL,
    proceedings_url TEXT NOT NULL,
    event_start TEXT, event_end TEXT, submission_deadline TEXT,
    UNIQUE(conference,year,proceedings_url)
);
CREATE TABLE IF NOT EXISTS discovery_papers (
    id INTEGER PRIMARY KEY,
    run_id INTEGER NOT NULL REFERENCES discovery_runs,
    title TEXT NOT NULL,
    url TEXT NOT NULL,
    venue TEXT NOT NULL,
    published TEXT NOT NULL,
    date_kind TEXT NOT NULL,
    status TEXT NOT NULL,
    edition_id INTEGER REFERENCES conference_editions,
    catalog_id TEXT REFERENCES papers,
    possible_duplicate INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS discovery_by_run ON discovery_papers(run_id);
CREATE TABLE IF NOT EXISTS source_provenance (
    paper_id INTEGER REFERENCES discovery_papers,
    source TEXT NOT NULL,
    external_id TEXT NOT NULL,
    url TEXT NOT NULL,
    doi TEXT,
    PRIMARY KEY(paper_id,source,external_id)
);
CREATE TABLE IF NOT EXISTS authors (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, identifier TEXT UNIQUE
);
CREATE TABLE IF NOT EXISTS paper_authors (
    paper_id INTEGER REFERENCES discovery_papers,
    author_id INTEGER REFERENCES authors,
    position INTEGER NOT NULL,
    PRIMARY KEY(paper_id,position)
);
CREATE TABLE IF NOT EXISTS paper_abstracts (
    paper_id INTEGER PRIMARY KEY REFERENCES discovery_papers,
    abstract TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS paper_contributions (
    paper_id INTEGER REFERENCES discovery_papers,
    category TEXT NOT NULL,
    passage TEXT NOT NULL,
    PRIMARY KEY(paper_id,category)
);
CREATE TABLE IF NOT EXISTS research_topics (
    paper_id INTEGER REFERENCES discovery_papers,
    area_id TEXT REFERENCES areas,
    PRIMARY KEY(paper_id,area_id)
);

-- Rebuildable analysis, scoped to a single discovery snapshot.
CREATE TABLE IF NOT EXISTS research_clusters (
    run_id INTEGER REFERENCES discovery_runs,
    cluster_id INTEGER NOT NULL,
    label TEXT NOT NULL,
    PRIMARY KEY(run_id,cluster_id)
);
CREATE TABLE IF NOT EXISTS paper_embeddings (
    paper_id INTEGER PRIMARY KEY REFERENCES discovery_papers,
    run_id INTEGER NOT NULL,
    cluster_id INTEGER NOT NULL,
    model TEXT NOT NULL,
    vector BLOB NOT NULL,
    FOREIGN KEY(run_id,cluster_id) REFERENCES research_clusters ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS extracted_ideas (
    paper_id INTEGER PRIMARY KEY REFERENCES discovery_papers,
    category TEXT NOT NULL,
    evidence TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS gap_candidates (
    paper_id INTEGER PRIMARY KEY REFERENCES discovery_papers,
    related_id INTEGER NOT NULL REFERENCES discovery_papers,
    evidence TEXT NOT NULL,
    question TEXT NOT NULL,
    CHECK(paper_id <> related_id)
);

-- Preserve the evidence used to draft an idea even when clusters are rebuilt.
CREATE TABLE IF NOT EXISTS proposal_evidence (
    idea_id TEXT REFERENCES ideas(id) ON DELETE CASCADE,
    paper_id INTEGER REFERENCES discovery_papers(id),
    role TEXT NOT NULL CHECK(role IN ('uncertainty','method')),
    passage TEXT NOT NULL,
    PRIMARY KEY(idea_id,role),
    UNIQUE(idea_id,paper_id)
);
CREATE TABLE IF NOT EXISTS novelty_reviews (
    idea_id TEXT PRIMARY KEY REFERENCES ideas(id) ON DELETE CASCADE,
    run_id INTEGER NOT NULL REFERENCES discovery_runs(id),
    gap_id TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('overlap','unverified')),
    matches TEXT NOT NULL,
    prior_url TEXT NOT NULL,
    reviewed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS experiment_plans (
    fingerprint TEXT PRIMARY KEY,
    idea_id TEXT NOT NULL REFERENCES ideas(id),
    packet TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS experiment_reviews (
    fingerprint TEXT REFERENCES experiment_plans,
    model TEXT NOT NULL,
    review TEXT NOT NULL,
    PRIMARY KEY(fingerprint,model)
);
CREATE TABLE IF NOT EXISTS experiment_decisions (
    fingerprint TEXT PRIMARY KEY REFERENCES experiment_plans,
    actor TEXT NOT NULL,
    reason TEXT NOT NULL,
    decision TEXT NOT NULL CHECK(decision IN ('approve','reject')),
    decided_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS scientific_checks (
    fingerprint TEXT PRIMARY KEY REFERENCES experiment_plans,
    reviewer TEXT NOT NULL,
    findings TEXT NOT NULL,
    checked_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS semantic_vectors (
    model TEXT NOT NULL,
    digest TEXT NOT NULL,
    vector BLOB NOT NULL,
    PRIMARY KEY(model,digest)
);
CREATE TABLE IF NOT EXISTS semantic_scores (
    paper_id INTEGER PRIMARY KEY REFERENCES discovery_papers(id) ON DELETE CASCADE,
    model TEXT NOT NULL,
    best_area TEXT REFERENCES areas(id),
    similarity REAL NOT NULL,
    background REAL NOT NULL,
    decision TEXT NOT NULL,
    matches TEXT NOT NULL
);
