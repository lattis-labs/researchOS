"""Build an offline evidence graph from a validated full-text snapshot."""

import argparse
from collections import Counter, defaultdict
from contextlib import closing
from itertools import combinations
import json
from pathlib import Path
import re
import sqlite3

if __package__:
    from . import audit_evidence, paper_text, relevance
else:
    import audit_evidence, paper_text, relevance

FIELDS = ("problem", "method", "findings", "limitations", "future work")
ROOT = Path("research-inventory/phase3")


def clean(text):
    return " ".join(re.sub(r"(?<=\w)-\n(?=[a-z])", "", text).split())


def embed(db, papers, encode=None):
    db.execute(
        """CREATE TABLE IF NOT EXISTS semantic_vectors(
        model TEXT, digest TEXT, vector BLOB NOT NULL, PRIMARY KEY(model,digest))"""
    )
    keys = [
        (p["id"], field) for p in papers for field in FIELDS if field in p["evidence"]
    ]
    by_id = {p["id"]: p for p in papers}
    if not keys:
        return {}, 0
    texts = [clean(by_id[pid]["evidence"][field]["text"]) for pid, field in keys]
    matrix, computed = relevance.vectors(db, texts, encode)
    return dict(zip(keys, matrix)), computed


# Dataset mentions are independent of semantic proximity. Preserve distinct variants.
BENCHMARKS = """HotpotQA MuSiQue TriviaQA NaturalQuestions GSM8K MGSM MATH500
HumanEval HumanEval+ MMLU-Pro MMLU ASQA BEIR AlpacaEval MT-Bench ELI5
TruthfulQA UltraFeedback HMMT WMDP FiQA SQuAD NarrativeQA LongBench
ScienceQA ConflictBank ShareGPT AIME GPQA GPQA-Diamond SWE-bench
SWE-bench-Verified IFEval CommonGen PopQA ARC-Challenge MBPP CNN/DailyMail
WikiText-103 MS-MARCO 2WikiMultiHopQA MedQA LiveCodeBench""".split()


def benchmark_pattern(name):
    return (
        re.escape(name)
        .replace(r"\-", r"[- ]?")
        .replace("NaturalQuestions", r"Natural\s?Questions")
    )


PATTERNS = [(name, re.compile(benchmark_pattern(name), re.I)) for name in BENCHMARKS]
BENCH = re.compile(
    r"(?<![\w-])(?:"
    + "|".join(benchmark_pattern(n) for n in sorted(BENCHMARKS, key=len, reverse=True))
    + r")(?![\w+-])",
    re.I,
)
METRIC = re.compile(
    r"\b(accuracy|latency|throughput|perplexity|recall|precision|F1|exact match|BLEU)\b",
    re.I,
)
UP = re.compile(r"\b(increase[ds]?|higher|rose|rises?|raised)\b", re.I)
DOWN = re.compile(r"\b(decrease[ds]?|lower|fell|drops?|dropped|reduce[ds]?)\b", re.I)


def datasets(papers):
    mentions = defaultdict(dict)
    for p in papers:
        for field in ("findings", "experimental setup", "comparison"):
            if field not in p["evidence"]:
                continue
            for hit in BENCH.finditer(clean(p["evidence"][field]["text"])):
                name = next(n for n, pattern in PATTERNS if pattern.fullmatch(hit[0]))
                mentions[name].setdefault(p["id"], field)
    return mentions


def direction(text):
    """Only unambiguous single-metric sentences can trigger a direction check."""
    metrics = {m.lower() for m in METRIC.findall(text)}
    if len(metrics) != 1 or re.search(
        r"\b(?:not|no|never|without|neither|cannot)\b", text, re.I
    ):
        return None
    up, down = bool(UP.search(text)), bool(DOWN.search(text))
    if up == down:
        return None
    return metrics.pop(), 1 if up else -1


def similar(vectors, left, right, minimum, limit=3):
    """Chunked exact dot products on normalized vectors, bounded per source."""
    import numpy as np

    a = sorted(i for i, f in vectors if f == left)
    b = sorted(i for i, f in vectors if f == right)
    if not a or not b:
        return
    target = np.stack([vectors[i, right] for i in b])
    for pos in range(0, len(a), 64):
        block = a[pos : pos + 64]
        scores = np.stack([vectors[i, left] for i in block]) @ target.T
        for i, row in zip(block, scores):
            matches = [j for j in np.flatnonzero(row >= minimum) if i != b[j]]
            for j in sorted(matches, key=lambda j: (-row[j], b[j]))[:limit]:
                yield i, b[j], round(float(row[j]), 5)


STOP = set(
    """this that these those their further limitations limitation possible promising
future setting settings prior existing explore exploring important direction directions
different several potential more larger broader other models language large results
approach work task tasks model evaluation despite empirical effectiveness methods
shows demonstrate demonstrates method training framework performance strong
propose presents introduce novel across benchmark benchmarks dataset datasets
baselines baseline outperforms experiments significantly achieve achieves provide
challenges challenge studies investigate paper study using current approaches
could might should remains focus focuses improve improves generalize generalization
compared within table figure extend extending research addressing additional acknowledge acknowledged avenues follows summarized foresee
leave plan range examine exploration comprehensive improving promising opportunities
aims aim interesting investigate challenging fundamental often complex explore aspects
superior indicate evaluated experimental effectively comparable crucial practice
margin option robust variant achieving achieved achieves existing discuss important
extensive future effort unified motivated ablation important outperform outperforms
demonstrate multiple domains paradigm ench grained centric wider variety strong
encourage these those directions direction significant consider proposed further
their also when they into than many across while which were through other after
only even over some under both where each what beyond still much them many
address application results performance evaluations empirical particularly""".split()
)


def anchors(papers):
    words = {}
    freq = Counter()
    for p in papers:
        union = set()
        for field, ref in p["evidence"].items():
            tokens = (
                set(re.findall(r"[a-z][a-z0-9]{3,}", clean(ref["text"]).lower())) - STOP
            )
            words[p["id"], field] = tokens
            union.update(tokens)
        freq.update(union)
    return {
        k: {t for t in ts if freq[t] <= max(4, len(papers) * 0.08)}
        for k, ts in words.items()
    }


def connect(papers, vectors, mentions):
    by_id = {p["id"]: p for p in papers}
    words = anchors(papers)
    edges = {}

    def add(i, j, left, right, kind, score=None, terms=None):
        if i > j and kind != "lead":
            i, j, left, right = j, i, right, left
        a = by_id[i]["evidence"][left]
        b = by_id[j]["evidence"][right]
        key = (i, j, kind, left, right)
        if key in edges:
            edges[key]["terms"] = sorted(set(edges[key]["terms"]) | set(terms or []))
            return
        edges[key] = dict(
            source=i,
            target=j,
            left=left,
            right=right,
            kind=kind,
            score=score,
            terms=terms or [],
            tied="tied" in (a["selection"], b["selection"]),
        )

    for name, ids in mentions.items():
        for i, j in combinations(sorted(ids), 2):
            add(i, j, ids[i], ids[j], "benchmark", terms=[name])
    for left, right, kind in [
        ("problem", "problem", "problem"),
        ("method", "method", "method"),
        ("findings", "findings", "results"),
        ("limitations", "limitations", "limitations"),
        ("future work", "future work", "future"),
        ("limitations", "method", "lead"),
        ("future work", "method", "lead"),
    ]:
        kept = Counter()
        for i, j, score in similar(vectors, left, right, 0.52, limit=12):
            terms = sorted(words[i, left] & words[j, right])
            if not terms or (score < 0.58 and len(terms) < 2) or kept[i] >= 3:
                continue
            kept[i] += 1
            add(i, j, left, right, kind, score, terms)
            if kind == "results":
                # Both findings must name the same benchmark and metric.
                shared = sorted(
                    n for n, m in mentions.items() if m.get(i) == m.get(j) == "findings"
                )
                x, y = (
                    direction(clean(by_id[pid]["evidence"]["findings"]["text"]))
                    for pid in (i, j)
                )
                if shared and x and y and x[0] == y[0] and x[1] != y[1]:
                    add(i, j, left, right, "direction", score, shared + [x[0]])
    return [edges[k] for k in sorted(edges)]


def save(db, papers, edges, mentions, summary):
    db.executescript(
        """
    PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS papers(id INTEGER PRIMARY KEY,title TEXT,url TEXT,venue TEXT,sha256 TEXT);
    CREATE TABLE IF NOT EXISTS areas(paper INTEGER REFERENCES papers ON DELETE CASCADE,area TEXT,PRIMARY KEY(paper,area));
    CREATE TABLE IF NOT EXISTS evidence(paper INTEGER REFERENCES papers ON DELETE CASCADE,field TEXT,page INTEGER,start INTEGER,length INTEGER,selection TEXT,passage TEXT,PRIMARY KEY(paper,field));
    CREATE TABLE IF NOT EXISTS benchmarks(name TEXT,paper INTEGER,field TEXT,PRIMARY KEY(name,paper),
      FOREIGN KEY(paper,field) REFERENCES evidence ON DELETE CASCADE);
    CREATE TABLE IF NOT EXISTS links(source INTEGER,target INTEGER,kind TEXT,left_field TEXT,right_field TEXT,score REAL,terms TEXT,tied INTEGER,
      PRIMARY KEY(source,target,kind,left_field,right_field), CHECK(source<>target),
      FOREIGN KEY(source,left_field) REFERENCES evidence ON DELETE CASCADE,
      FOREIGN KEY(target,right_field) REFERENCES evidence ON DELETE CASCADE);
    CREATE INDEX IF NOT EXISTS incoming ON links(target,kind);
    CREATE TABLE IF NOT EXISTS snapshot(id INTEGER PRIMARY KEY,metadata TEXT);
    """
    )
    with db:
        db.execute("DELETE FROM papers")
        db.executemany(
            "INSERT INTO papers VALUES (:id,:title,:url,:venue,:sha256)", papers
        )
        db.executemany(
            "INSERT INTO areas VALUES (?,?)",
            ((p["id"], a) for p in papers for a in p["areas"]),
        )
        db.executemany(
            "INSERT INTO evidence VALUES (?,?,?,?,?,?,?)",
            (
                (
                    p["id"],
                    k,
                    v["page"],
                    v["start"],
                    v["length"],
                    v["selection"],
                    v["text"],
                )
                for p in papers
                for k, v in p["evidence"].items()
            ),
        )
        db.executemany(
            "INSERT INTO benchmarks VALUES (?,?,?)",
            ((n, i, f) for n, m in mentions.items() for i, f in m.items()),
        )
        db.executemany(
            "INSERT INTO links VALUES (:source,:target,:kind,:left,:right,:score,:terms,:tied)",
            (dict(e, terms=json.dumps(e["terms"])) for e in edges),
        )
        db.execute(
            "INSERT OR REPLACE INTO snapshot VALUES (1,?)", (json.dumps(summary),)
        )


def build(folder, encode=None):
    report = audit_evidence.audit(folder)
    papers = json.loads((folder / "evidence.json").read_text())["papers"]
    for p in papers:
        p["local"] = (
            paper_text.pdf_file(folder, p["pdf"]).relative_to(folder).as_posix()
        )
    with closing(sqlite3.connect(folder / "graph.db")) as db:
        vectors, computed = embed(db, papers, encode)
        mentions = datasets(papers)
        edges = connect(papers, vectors, mentions)
        summary = dict(
            report,
            model=relevance.VERSION,
            benchmarks=len(mentions),
            links=len(edges),
            linked_papers=len({e[k] for e in edges for k in ("source", "target")}),
            counts=dict(Counter(e["kind"] for e in edges)),
        )
        save(db, papers, edges, mentions, summary)
    payload = json.dumps(
        dict(summary=summary, papers=papers, links=edges, benchmarks=mentions),
        ensure_ascii=False,
        separators=(",", ":"),
    )
    template = Path(__file__).with_name("paper_graph.html").read_text()
    (folder / "graph.json").write_text(payload, encoding="utf8")
    (folder / "graph.html").write_text(
        template.replace("__GRAPH__", payload.replace("<", "\\u003c")), encoding="utf8"
    )
    print(dict(summary, computed=computed))
    return summary


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--out",
        type=Path,
        default=ROOT,
        help="Directory containing evidence.json, text.db and pdfs",
    )
    build(parser.parse_args().out)
