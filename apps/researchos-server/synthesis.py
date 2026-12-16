"""Local evidence comparison. Never equate term overlap with a resolved research question."""
from collections import Counter
from contextlib import closing
from hashlib import sha256
from itertools import combinations
import json
import re
import sqlite3
import time

from scripts import paper_graph
from project_agents import tokens

# These paired controls are proposals, not reported author methods.
PROBES = {
    "Retention across task orders": (
        r"forgetting|prior capabilities|previously learned|task order|backward transfer",
        r"task order|order sensitivity|task permutation|sequence order|order of tasks",
        "reverse the task sequence", "worst prior-task accuracy drop at matched new-task accuracy"),
    "Robustness to supervision noise": (
        r"nois[ey]|corrupt|incorrect labels|non-expert|imperfect supervision",
        r"label noise|noisy (?:labels|demonstrations)|annotation errors|corrupted labels",
        "replace 10% of training labels with incorrect labels", "loss of held-out accuracy"),
    "Cost at matched quality": (
        r"overhead|cost|computational|resources|latency|expensive|memory usage|inefficien",
        r"matched (?:quality|accuracy)|equal compute|fixed budget|iso-accuracy|cost.performance",
        "halve the inference budget at a fixed quality threshold", "fraction of requests missing that threshold"),
    "Generalization across languages": (
        r"monolingual|languages?|multilingual|english.only|cross.lingual",
        r"cross.lingual|held.out languages?|unseen languages?|zero.shot transfer",
        "switch to a held-out language with paired translations", "drop in task success rate"),
    "Long-context robustness": (
        r"context (?:length|window)|longer (?:inputs|sequences)|long.context|long documents",
        r"context length|distractor|lost in the middle|needle.in.a.haystack",
        "double context length using irrelevant passages", "drop in exact-match accuracy"),
    "Transfer to unseen domains": (
        r"generaliz|other domains|domain shift|out.of.distribution|other datasets",
        r"held.out domain|domain shift|out.of.distribution|cross.domain",
        "hold out an entire application domain", "increase in task error rate"),
    "Sensitivity to model scale": (
        r"parameter counts?|model size|model scale|larger models|smaller models",
        r"scaling laws?|different model sizes|model scale|multiple model sizes",
        "reduce parameter count within one model family", "drop in held-out accuracy"),
}
IGNORE = set("propose method methods results approach training performance experiments show task tasks existing different paper framework improve also data work future challenges compared problem datasets dataset across first without accuracy".split())


def terms(text):
    return tokens(text) - IGNORE


CONCEPTS = {
    "self-distillation": r"self[- ]distill",
    "retention": r"forgetting|previously learned|prior capabilities|backward transfer",
    "task sequences": r"continual learning|class.incremental|task.incremental",
    "replay": r"experience replay|memory replay|replay buffer",
    "model editing": r"knowledge editing|model editing",
    "retrieval augmentation": r"retrieval.augmented|\bRAG\b",
    "language transfer": r"cross.lingual|multilingual",
    "domain shift": r"domain shift|out.of.distribution",
    "label noise": r"noisy labels|label noise",
    "long context": r"long.context|long documents",
}


def read(record):
    """Keep every extracted statement attached to the original field and location."""
    fields = record["evidence"]
    signals = {"benchmarks": {}, "metrics": {}}
    for name in ("experimental setup", "comparison", "findings"):
        text = paper_graph.clean(fields.get(name, {}).get("text", ""))
        for hit in paper_graph.BENCH.finditer(text):
            key = next(n for n, pattern in paper_graph.PATTERNS if pattern.fullmatch(hit[0]))
            signals["benchmarks"].setdefault(key, name)
        for hit in paper_graph.METRIC.finditer(text):
            signals["metrics"].setdefault(hit[0].lower(), name)
    fields = {k: {f: x[f] for f in ("page", "text", "section", "selection") if f in x}
              for k, x in fields.items() if x.get("text")}
    concepts = [name for name, pattern in CONCEPTS.items()
                if re.search(pattern, record["title"]+" "+(record["abstract"] or ""), re.I)]
    return {k: record[k] for k in ("id", "url", "title", "venue", "pdf", "topics")} | {
        "concepts": concepts, "fields": fields, "signals": signals, "abstract": record["abstract"],
        "has_pdf": any(x.get("page") for x in fields.values())}


def compare(papers):
    pairs = []
    for a, b in combinations(papers, 2):
        shared = {k: sorted(set(a["signals"][k]) & set(b["signals"][k])) for k in a["signals"]}
        topics = sorted(set(a["topics"]) & set(b["topics"]))
        def focus(p):
            return terms(p["title"]+" "+p["fields"].get("method", {}).get("text", ""))
        common = sorted(focus(a) & focus(b))
        if shared["benchmarks"] and shared["metrics"]:
            status = "Check split and baseline"
        elif shared["benchmarks"]:
            status = "Check outcome definitions"
        else:
            status = "No shared benchmark extracted"
        pairs.append(dict(ids=[a["id"], b["id"]], shared=shared, concepts=sorted(set(a["concepts"]) & set(b["concepts"])), terms=common, topics=topics, status=status))
    return pairs


def find_questions(papers, pairs):
    """Require a traceable source cue and an independently relevant second method."""
    by_id = {p["id"]: p for p in papers}
    suggestions = {}
    for a in papers:
        if not a["abstract"] or not a["fields"].get("method"):
            continue
        for field in ("limitations", "future work"):
            cue = a["fields"].get(field)
            if not cue or not cue.get("page"):
                continue
            for label, (pattern, _, change, metric) in PROBES.items():
                if not re.search(pattern, paper_graph.clean(cue["text"]), re.I):
                    continue
                for pair in pairs:
                    if a["id"] not in pair["ids"] or not pair["topics"]:
                        continue
                    b = by_id[next(k for k in pair["ids"] if k != a["id"])]
                    if not b["abstract"] or not b["fields"].get("method"):
                        continue
                    benchmarks = pair["shared"]["benchmarks"]
                    overlap = terms(a["title"]) & terms(b["title"])
                    concept = re.search(pattern, b["title"]+" "+b["abstract"], re.I)
                    if not benchmarks and not (concept and (overlap or len(pair["terms"]) >= 2 or len(pair["concepts"]) >= 2)):
                        continue
                    score = (bool(benchmarks), bool(pair["shared"]["metrics"]), b["has_pdf"],
                             len(overlap), len(pair["terms"]), field == "limitations")
                    if label in suggestions and score <= suggestions[label][0]:
                        continue
                    keys = [a["id"], b["id"]]
                    digest = sha256(json.dumps([keys, label, field, cue["text"]]).encode()).hexdigest()[:20]
                    suggestions[label] = (score, dict(id=digest, label=label, keys=keys, field=field,
                        change=change, metric=metric, benchmarks=benchmarks,
                        question=f"Which method has a smaller {metric} when we {change}?",
                        hypothesis=f"The first method will show a smaller {metric} than the second under the same intervention.",
                        test=f"First reproduce both methods on the same task. Then {change}. Compare each method with its own unchanged control using identical test items and three paired seeds. Hold out whole tasks before tuning. Bootstrap paired differences by task. Do not claim an improvement if the 95% interval includes zero or favors the second method.",
                        risk="Budget for 12 evaluations plus reproduction. Verify dataset access, split, metric direction and checkpoint compatibility. Stop if the methods cannot be evaluated on the same task."))
    return [row for _, row in sorted(suggestions.values(), key=lambda x: x[0], reverse=True)]


def screen(db, papers, questions):
    """Search alternate condition names in all indexed abstracts, including the chosen papers."""
    selected = {p["id"]: p for p in papers}
    pending = []
    for q in questions:
        targets = set()
        for key in q["keys"]:
            targets.update(terms(selected[key]["title"]))
        pattern = re.compile(PROBES[q["label"]][1], re.I)
        pending.append((q, targets, pattern, []))
    if not pending:
        return 0
    total = 0
    for key, meta, abstract in db.execute("""
        SELECT id,summary,json_extract(body,'$.abstract') FROM papers
        WHERE trim(json_extract(body,'$.abstract'))<>''
    """):
        total += 1
        row = json.loads(meta)
        for q, targets, pattern, matches in pending:
            if not pattern.search(abstract):
                continue
            common = targets & terms(row["title"])
            bench = {name for name, regex in paper_graph.PATTERNS if name in q["benchmarks"] and regex.search(abstract)}
            if not (common or bench or key in q["keys"]):
                continue
            excerpt = next((s for s in re.split(r"(?<=[.!?])\s+", abstract) if pattern.search(s)), "")
            if not excerpt:
                continue
            matches.append((key in q["keys"], len(bench), len(common), key,
                            dict(id=key, title=row["title"], url=row["url"], passage=excerpt)))
    for q, _, pattern, matches in pending:
        q["query"] = pattern.pattern
        q["matches"] = len(matches)
        q["prior"] = [hit[-1] for hit in sorted(matches, reverse=True)[:3]]
        q["blocked"] = any(hit[0] for hit in matches) or any(
            pattern.search(ref["text"]) for key in q["keys"]
            for field, ref in selected[key]["fields"].items() if field in ("experimental setup", "comparison", "findings"))
    return total


def build(db, records):
    papers = [read(record) for record in records]
    pairs = compare(papers)
    questions = find_questions(papers, pairs)
    screened = screen(db, papers, questions)
    repeated = Counter(t for p in papers for t in p["concepts"])
    themes = [word for word, count in repeated.most_common() if count >= 2][:8]
    return dict(papers=papers, pairs=pairs, questions=questions, screened=screened, themes=themes)


def save(path, report):
    payload = json.dumps(report, sort_keys=True)
    key = sha256(payload.encode()).hexdigest()[:24]
    with closing(sqlite3.connect(path, timeout=10)) as db, db:
        db.execute("INSERT OR IGNORE INTO syntheses VALUES(?,?,?,?)",
                   (key, time.time_ns()//1000000, report["papers"][0]["title"], payload))
    return {"id": key}


def get(db, key):
    if not key:
        return [dict(id=k, created=t, title=title) for k,t,title in db.execute(
            "SELECT id,created,title FROM syntheses ORDER BY created DESC LIMIT 30")]
    row = db.execute("SELECT created,payload FROM syntheses WHERE id=?", (key,)).fetchone()
    if not row:
        raise ValueError("This comparison is unavailable in this workspace.")
    return dict(id=key, created=row[0], **json.loads(row[1]))
