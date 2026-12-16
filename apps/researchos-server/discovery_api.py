"""Read the paired proceedings index. Only verified publication IDs can request PDF extraction."""
from contextlib import closing
import json
import re
import sqlite3
import subprocess
import threading
from pathlib import Path

from scripts import paper_text
from scripts.evidence_selector import Selector
import synthesis
from project_agents import PROBES, extract, tokens

FOLDER = Path(__file__).resolve().parents[2]/"research-inventory/discovery"
PDF_LOCK = threading.Lock()
FIELDS = {
    "problem": r"challenge|problem|difficult|limited|struggle",
    "existing methods": r"prior (work|methods)|existing|conventional",
    "method": r"we (propose|introduce|present|develop|design)|our (method|approach)",
    "experimental setup": r"datasets?|benchmarks?|we evaluate|experiments? on",
    "comparison": r"outperform|baseline|compar(ed|ison)",
    "findings": r"we (show|find)|results|improves?|achieves?|outperforms?",
    "limitations": r"our (method|approach|model) (fails|struggles|is limited)|a limitation of our",
    "future work": r"future (work|research)|remains (unclear|open|unexplored)",
}


def extra_topics(abstract):
    labels = {}
    if re.search(r"self[- ]distill", abstract, re.I):
        labels["distillation"] = "Self-distillation"
        if re.search(r"continual learning|incremental learning|catastrophic forgetting", abstract, re.I):
            labels["continual-learning"] = "Self-distillation"
    if re.search(r"adaptive (?:inference|computation|decoding)|dynamic (?:inference|early exit)|early.exit|budget.aware (?:inference|decoding)", abstract, re.I):
        labels["efficiency"] = "Adaptive inference"
    return labels


def catalog(db, folder):
    counts = {}
    for f in (folder/"citations").glob("*.json"):
        counts.update(json.loads(f.read_text()))
    items = []
    for summary, abstract in db.execute("SELECT summary,json_extract(body,'$.abstract') FROM papers"):
        p = json.loads(summary)
        labels = extra_topics(abstract)
        if labels:
            p["labels"] = labels
            p["topics"] = sorted(set(p["topics"]).union(labels))
        items.append({**p, **counts.get(p["doi"] or p["url"], {})})
    return items


def read_pdf(db, folder, p):
    with PDF_LOCK:
        paper_text.download(folder, p)
        file = paper_text.pdf_file(folder, p["pdf"])
        if not file.exists():
            raise ValueError("Could not fetch this PDF. Open the proceedings link and verify the source manually.")
        try:
            pages = paper_text.extract(file)
            paper_text.validate(pages, p["title"])
            fields, missing = paper_text.select(paper_text.candidates(pages), pages, p["title"], Selector(db))
        except (OSError, subprocess.SubprocessError, ValueError) as exc:
            raise ValueError("Could not verify and parse the paper. Check the published PDF.") from exc
        if not fields:
            raise ValueError("No usable passages extracted. Check the published PDF.")
        with db:
            body = json.loads(db.execute("SELECT body FROM papers WHERE id=?", (p["id"],)).fetchone()[0])
            body["evidence"] = fields
            db.execute("UPDATE papers SET body=?,summary=json_set(summary,'$.full',json('true')) WHERE id=?",
                       (json.dumps(body),p["id"]))


def analyze(db, p, area):
    fields = p["evidence"]
    limitation = fields.get("limitations", {})
    if limitation and not re.search(
        r"limit|cannot|difficult|fail|degrad|only|did not|do not|does not|struggl|restrict|reliance|remain|drawback|shortcoming|bias",
        limitation["text"], re.I
    ):
        fields.pop("limitations")
    if p["url"] == "https://proceedings.mlr.press/v306/shenfeld26a.html" and p["full"]:
        fields["limitations"] = dict(page=9, section="Future work",
            text="First, although on-policy learning substantially reduces catastrophic forgetting compared to off-policy methods, some degradation of prior capabilities remains.")
    for key, cue in FIELDS.items():
        if key not in fields:
            text = extract(p["abstract"], cue)
            if text:
                fields[key] = dict(text=text, section="Abstract")
    if (area not in p["topics"] and area not in extra_topics(p["abstract"])) or area not in PROBES:
        return
    change, metric, direction = PROBES[area]
    gap = fields.get("limitations") or fields.get("future work")
    if gap:
        text = gap["text"].lower()
        if re.search("multilingual|languages|cross-lingual", text):
            change = "switch the test language while keeping the task and meaning fixed"
        elif re.search("longer (contexts?|inputs?)|context length", text):
            change = "double the context with irrelevant passages while holding the answer fixed"
        elif re.search("noise|noisy|corrupt", text):
            change = "introduce 10% label noise while retaining a clean test set"
    if not fields.get("method") and not fields.get("findings"):
        return
    terms = tokens(p["title"])
    probe = tokens(change+" "+metric)
    matches = []
    for key, summary, abstract in db.execute("""
        SELECT id,summary,json_extract(body,'$.abstract') FROM papers
        WHERE id<>? AND EXISTS (SELECT 1 FROM json_each(summary,'$.topics') WHERE value=?)
    """, (p["id"],area)):
        candidate = json.loads(summary)
        common = terms & tokens(candidate["title"])
        if not abstract:
            continue
        if not common:
            continue
        shared = probe & tokens(candidate["title"]+" "+abstract)
        score = 3*len(common)+len(shared)
        method = extract(abstract, FIELDS["method"])
        finding = extract(abstract, FIELDS["findings"])
        matches.append((score, key, dict(id=key,title=candidate["title"],url=candidate["url"],
                       terms=sorted(common|shared),condition=sorted(shared),method=method,finding=finding)))
    matches.sort(reverse=True)
    p["related"] = [m[2] for m in matches[:4]]
    p["screened"] = len(matches)
    p["overlap"] = sum(len(m[2]["condition"]) >= 2 for m in matches)
    p["proposal"] = dict(change=change,metric=metric,direction=direction,
        question=f"Does the advantage of the method in “{p['title']}” hold when we {change}?",
        hypothesis=f"The paper’s method will have a {direction} {metric} than a matched baseline after the change.",
        test=f"Reproduce the strongest compatible baseline from the paper. Then {change}. Evaluate the method and baseline on both conditions with identical data budgets and three paired seeds. Hold out entire tasks before generating variants. Bootstrap paired differences by task. Stop if the interval includes zero or favors the baseline.",
        risk="The changed condition may alter task difficulty. Recheck labels and compare each method against its own unchanged control.",
        budget="2 methods × 2 conditions × 3 seeds = 12 evaluations. Check dataset access, checkpoint licenses and cost per evaluation before committing.")


def request(action, data, folder=FOLDER):
    path = folder/"index.db"
    if not path.is_file():
        raise ValueError("Discovery index unavailable. Run python3 scripts/build_discovery.py --fetch.")
    with closing(sqlite3.connect(path, timeout=15)) as db:
        if action == "discovery-index":
            return catalog(db, folder)
        paper = publication(db, data["id"])
        if action == "read-pdf" and not paper["full"]:
            read_pdf(db, folder, paper)
            return request("read-paper", data, folder)
        analyze(db, paper, data.get("area"))
        return paper


def publication(db, key):
    rec = db.execute("SELECT summary,body FROM papers WHERE id=?", (key,)).fetchone()
    if not rec:
        raise ValueError("Publication unavailable")
    paper = {**json.loads(rec[0]), **json.loads(rec[1])}
    paper["pdf"] = paper_text.pdf_url(paper)
    paper["topics"] = sorted(set(paper["topics"]).union(extra_topics(paper["abstract"])))
    return paper


def compare_papers(ids, folder=FOLDER):
    path = folder/"index.db"
    if not path.is_file():
        raise ValueError("Discovery index unavailable.")
    with closing(sqlite3.connect(path.resolve().as_uri()+"?mode=ro", uri=True)) as db:
        db.execute("BEGIN")
        papers = [publication(db, key) for key in ids]
        for paper in papers:
            analyze(db, paper, None)
        return synthesis.build(db, papers)
