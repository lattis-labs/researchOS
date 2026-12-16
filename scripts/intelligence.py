"""Cluster proceedings titles and extract review candidates from one discovery run."""

import argparse
from collections import Counter, defaultdict
from datetime import date
import json
from pathlib import Path
import re

if __package__:
    from . import inventory
else:
    import inventory

STOP = "llm llms large language models model using based improving towards enhancing self aware via study new approach leveraging understanding exploring"
UNCERTAINTY = re.compile(
    r"\b(remains? (?:unclear|unknown|a challenge|challenging|unexplored|difficult|an open)|still (?:fail|struggle|face)|little is known|underexplored|poorly understood|open question)\b",
    re.I,
)
PROPOSAL = re.compile(r"\bwe (?:propose|introduce|present|develop|design)\b", re.I)


def corpus(db, run):
    rows = db.execute(
        """SELECT p.id,p.title,p.url,p.published,p.venue,a.abstract,
        e.conference FROM discovery_papers p
        LEFT JOIN paper_abstracts a ON a.paper_id=p.id
        LEFT JOIN conference_editions e ON e.id=p.edition_id
        WHERE p.run_id=? AND p.status='proceedings' AND p.possible_duplicate=0
        ORDER BY p.url,p.id""",
        (run,),
    )
    papers = []
    for row in rows:
        p = dict(row)
        abstract = p.pop("abstract") or ""
        p["has_abstract"] = bool(abstract)
        sentences = [
            s.strip()
            for s in re.split(r"(?<=[.!?])\s+", abstract)
            if 35 <= len(s.strip()) <= 700
        ]
        p["idea"] = next((s for s in sentences if PROPOSAL.search(s)), None)
        p["uncertainty"] = next(
            (s for s in sentences if UNCERTAINTY.search(s) and not PROPOSAL.search(s)),
            None,
        )
        p["areas"] = [
            r[0]
            for r in db.execute(
                "SELECT area_id FROM research_topics WHERE paper_id=? ORDER BY area_id",
                (p["id"],),
            )
        ]
        papers.append(p)
    return papers


def trends(papers, start, end):
    """Compare within-venue shares across halves. Exclude imprecise boundary months."""
    start, end = date.fromisoformat(start), date.fromisoformat(end)
    mid = start + (end - start) // 2
    groups = defaultdict(lambda: [Counter(), Counter()])
    sizes = defaultdict(lambda: [0, 0])
    for p in papers:
        venue = p["conference"]
        stamp = p["published"]
        if not venue or (
            len(stamp) == 7
            and stamp in {d.strftime("%Y-%m") for d in (start, mid, end)}
        ):
            continue
        half = int(stamp >= mid.isoformat())
        groups[venue][half].update([p["cluster"]])
        sizes[venue][half] += 1
    changes = []
    for venue, (before, after) in sorted(groups.items()):
        n, m = sizes[venue]
        if not n or not m:
            continue
        for key in sorted(before.keys() | after.keys()):
            changes.append(
                dict(
                    venue=venue,
                    cluster=key,
                    earlier=before[key],
                    later=after[key],
                    earlier_total=n,
                    later_total=m,
                    points=round(100 * (after[key] / m - before[key] / n), 2),
                )
            )
    return dict(midpoint=mid.isoformat(), coverage=dict(sizes), changes=changes)


def cluster(papers, k):
    import numpy as np
    from sklearn.cluster import KMeans
    from sklearn.decomposition import TruncatedSVD
    from sklearn.feature_extraction.text import TfidfVectorizer, ENGLISH_STOP_WORDS
    from sklearn.preprocessing import normalize
    from sklearn.neighbors import NearestNeighbors
    from threadpoolctl import threadpool_limits

    if not 1 <= k <= len(papers):
        raise ValueError(
            "Choose between one cluster and the number of proceedings papers"
        )
    tfidf = TfidfVectorizer(
        stop_words=sorted(ENGLISH_STOP_WORDS.union(STOP.split())),
        ngram_range=(1, 2),
        sublinear_tf=True,
        max_features=50000,
    )
    matrix = tfidf.fit_transform(p["title"] for p in papers)
    terms = tfidf.get_feature_names_out()
    dims = min(128, min(matrix.shape) - 1)
    with threadpool_limits(limits=1):
        if dims > 0:
            vectors = TruncatedSVD(n_components=dims, random_state=42).fit_transform(
                matrix
            )
        else:
            vectors = matrix.toarray()
        vectors = normalize(vectors).astype("<f4")
        labels = KMeans(n_clusters=k, n_init=10, random_state=42).fit_predict(vectors)
        distances, indices = (
            NearestNeighbors(n_neighbors=min(5, len(papers)), metric="cosine")
            .fit(vectors)
            .kneighbors(vectors)
        )
    names = {}
    for label in sorted(set(labels)):
        members = labels == label
        weights = np.asarray(matrix[members].mean(axis=0)).ravel()
        weights *= np.array([1.55 if " " in term else 1 for term in terms])
        words = []
        for j in np.argsort(-weights):
            if weights[j] <= 0 or len(words) == 3:
                break
            if not any(set(terms[j].split()) & set(w.split()) for w in words):
                words.append(terms[j])
        names[int(label)] = " · ".join(words) or "Unclassified"
    by_id = {p["id"]: j for j, p in enumerate(papers)}
    frequency = np.asarray((matrix > 0).sum(axis=0)).ravel()
    specific = [
        {j for j in row.indices if frequency[j] <= max(2, len(papers) * 0.035)}
        for row in matrix
    ]
    for i, p in enumerate(papers):
        p["cluster"] = int(labels[i])
        p["related"] = [
            dict(id=papers[j]["id"], score=round(float(1 - d), 3))
            for j, d in zip(indices[i], distances[i])
            if i != j and d < 0.60 and specific[i] & specific[j]
        ][:3]
        p["question"] = None
        if not p["uncertainty"] or not p["related"]:
            continue
        # Require corroborating vocabulary from both abstracts, beyond similar titles.
        cue = set(tfidf.transform([p["uncertainty"]]).indices)
        for link in p["related"]:
            j = by_id[link["id"]]
            other = papers[j]
            if not other["idea"]:
                continue
            overlap = cue.intersection(tfidf.transform([other["idea"]]).indices)
            anchor = [
                terms[t]
                for t in sorted(overlap)
                if frequency[t] <= max(2, len(papers) * 0.035)
            ]
            if len(anchor) < 2 and not any(" " in term for term in anchor):
                continue
            p["comparison"] = other["id"]
            p["question"] = (
                f"Does the proposed method in “{other['title']}” address the uncertainty in the highlighted passage under comparable evaluation conditions?"
            )
            break
    return names, vectors


def save(db, run, papers, names, vectors):
    with db:
        db.execute("DELETE FROM research_clusters WHERE run_id=?", (run,))
        for table in ("extracted_ideas", "gap_candidates"):
            db.execute(
                f"DELETE FROM {table} WHERE paper_id IN (SELECT id FROM discovery_papers WHERE run_id=?)",
                (run,),
            )
        db.executemany(
            "INSERT INTO research_clusters VALUES (?,?,?)",
            [(run, k, v) for k, v in names.items()],
        )
        for p, v in zip(papers, vectors, strict=True):
            db.execute(
                "INSERT INTO paper_embeddings VALUES (?,?,?,?,?)",
                (p["id"], run, p["cluster"], "title-tfidf-lsa-v1", v.tobytes()),
            )
            if p["idea"]:
                db.execute(
                    "INSERT INTO extracted_ideas VALUES (?,?,?)",
                    (p["id"], "abstract-proposal", p["idea"]),
                )
            if p["question"]:
                db.execute(
                    "INSERT INTO gap_candidates VALUES (?,?,?,?)",
                    (p["id"], p["comparison"], p["uncertainty"], p["question"]),
                )


def analyze(db, run, out, k=None):
    meta = db.execute("SELECT * FROM discovery_runs WHERE id=?", (run,)).fetchone()
    if not meta or meta["status"] not in ("complete", "partial"):
        raise ValueError("Select a completed or partial discovery run")
    papers = corpus(db, run)
    if not papers:
        raise ValueError(
            "No proceedings in this run. Run discovery with --sources acl pmlr"
        )
    names, vectors = cluster(
        papers, k if k is not None else max(1, min(30, round(len(papers) ** 0.5 / 2)))
    )
    sources = [
        dict(r)
        for r in db.execute(
            "SELECT source,status,error,limited FROM discovery_sources WHERE run_id=?",
            (run,),
        )
    ]
    data = dict(
        run=dict(meta),
        sources=sources,
        papers=papers,
        clusters=names,
        trends=trends(papers, meta["start_date"], meta["end_date"]),
    )
    save(db, run, papers, names, vectors)
    out.mkdir(parents=True, exist_ok=True)
    if __package__:
        from .proposals import prepare
    else:
        from proposals import prepare
    prepare(db, run, out)
    payload = json.dumps(data, ensure_ascii=False)
    (out / "intelligence.json").write_text(payload, encoding="utf8")
    template = Path(__file__).with_name("intelligence.html").read_text(encoding="utf8")
    (out / "intelligence.html").write_text(
        template.replace("__DATA__", payload.replace("<", "\\u003c")), encoding="utf8"
    )
    return data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", default="research.db")
    parser.add_argument("--out", type=Path, default=Path("research-inventory"))
    parser.add_argument("--run", type=int)
    parser.add_argument("--clusters", type=int)
    args = parser.parse_args()
    db = inventory.connect(args.db)
    try:
        run = args.run
        if run is None:
            run = db.execute(
                """SELECT max(r.id) FROM discovery_runs r WHERE status IN ('complete','partial')
                AND EXISTS (SELECT 1 FROM discovery_papers p WHERE p.run_id=r.id AND p.status='proceedings' AND possible_duplicate=0)"""
            ).fetchone()[0]
        data = analyze(db, run, args.out, args.clusters)
        print(
            f"Run {run} · {len(data['papers'])} papers · {len(data['clusters'])} clusters · {args.out / 'intelligence.html'}"
        )
    except (ValueError, ImportError) as exc:
        parser.error(str(exc))
    finally:
        db.close()


if __name__ == "__main__":
    main()
