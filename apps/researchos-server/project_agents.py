"""Offline, extractive project reviews using the ResearchOS runtime contracts."""
import hashlib
import json
import math
import re
import sqlite3
from collections import Counter
from contextlib import closing
from pathlib import Path

from researchos.orchestrator import Orchestrator
from researchos.store import Store

INVENTORY = Path(__file__).resolve().parents[2] / "research-inventory/phase2/compact.db"
STOP = set("with this that from using under language models model large llms learning what does when into between based over through their these have which than more self enables enabling towards improving testing".split())
# Proposed robustness probes, never presented as findings from the articles.
PROBES = {
    "continual-learning": ("reverse the task order", "worst prior-task accuracy drop", "smaller"),
    "distillation": ("replace 10% of teacher demonstrations with incorrect examples", "held-out accuracy loss", "smaller"),
    "retrieval": ("add a plausible but irrelevant passage to each context", "fraction of supported claims", "higher"),
    "agents": ("rename tool arguments consistently in the schema", "successful task completion rate", "higher"),
    "evaluation": ("permute answer order", "fraction of inconsistent judgments", "smaller"),
    "reasoning": ("paraphrase each problem without changing the answer", "exact-match accuracy", "higher"),
    "architecture": ("double the number of distractor tokens", "held-out accuracy", "higher"),
    "efficiency": ("double the concurrent request count", "95th percentile latency at matched quality", "smaller"),
    "personalization": ("withhold the latest user interaction", "held-out preference agreement", "higher"),
    "post-training": ("randomly reverse 10% of preference labels", "held-out preference agreement", "higher"),
}


def tokens(text):
    return set(re.findall(r"[a-z0-9]{4,}", text.lower())) - STOP


def aliases(url, catalog):
    return [k for k in (catalog, "pub-"+url[8:].rstrip("/").replace("/", "-"),
                         "study-"+hashlib.sha256(url.encode()).hexdigest()[:20]) if k]


def extract(abstract, cue):
    sentences = re.split(r"(?<=[.!?])\s+", abstract.strip())
    return next((s for s in sentences if re.search(cue, s, re.I)), "")


class Discovery:
    def __init__(self, record, inventory):
        self.record, self.inventory = record, inventory

    def collect(self):
        if not self.inventory.is_file():
            raise ValueError("Local abstract inventory missing. Configure --inventory with a completed discovery database.")
        with closing(sqlite3.connect(self.inventory.resolve().as_uri()+"?mode=ro", uri=True)) as db:
            run = db.execute("SELECT id,end_date FROM discovery_runs WHERE status='complete' ORDER BY id DESC LIMIT 1").fetchone()
            if not run:
                raise ValueError("No completed discovery snapshot.")
            areas = {k: (name, desc) for k, name, desc in db.execute("SELECT id,name,description FROM areas")}
            records = db.execute("""
                SELECT d.id,d.title,d.url,d.venue,d.catalog_id,a.abstract,group_concat(t.area_id)
                FROM discovery_papers d JOIN paper_abstracts a ON a.paper_id=d.id
                LEFT JOIN research_topics t ON t.paper_id=d.id
                WHERE d.run_id=? AND d.possible_duplicate=0 AND d.status IN ('proceedings','indexed-published')
                AND trim(a.abstract)<>'' AND d.url LIKE 'https://%' GROUP BY d.id ORDER BY d.id
            """, (run[0],)).fetchall()
        keys = self.record.get("keys") or self.record["paperIds"]
        paired = self.inventory.parent.parent/"discovery/index.db"
        if paired.is_file():
            with closing(sqlite3.connect(paired.resolve().as_uri()+"?mode=ro", uri=True)) as other:
                for metadata, abstract in other.execute("""
                        SELECT summary,json_extract(body,'$.abstract') FROM papers
                        WHERE json_extract(summary,'$.date') LIKE '2025-%' AND json_extract(body,'$.abstract')<>''
                """):
                    p = json.loads(metadata)
                    records.append((p["id"],p["title"],p["url"],p["venue"],None,abstract,",".join(p["topics"])))
        pool, matched, frequencies = {}, {}, Counter()
        for _, title, url, venue, catalog, abstract, topics in records:
            ids = aliases(url, catalog)
            if url not in pool:
                terms = tokens(title)
                frequencies.update(terms)
                pool[url] = (terms, dict(paper_id=ids[0], title=title, abstract=abstract,
                                         canonical_url=url, source=venue, publication_status="published",
                                         topics=sorted(set((topics or "").split(",")) & areas.keys())))
            for key in ids:
                if key in keys:
                    matched[key] = url
        missing = [key for key in keys if key not in matched]
        if missing:
            raise ValueError("No full abstract in snapshot "+str(run[0])+" for "+", ".join(missing)+". Check linked papers.")
        urls = list(dict.fromkeys(matched[k] for k in keys))
        query = tokens(self.record["title"]+" "+self.record.get("question", ""))
        for url in urls:
            query.update(pool[url][0])
        anchors = set(query)
        phrases = set()
        for u in urls:
            words = re.findall(r"[a-z0-9]+", pool[u][1]["title"].lower())
            phrases.update(zip(words, words[1:]))
        areas_used = {t for u in urls for t in pool[u][1]["topics"]}
        if "continual-learning" in areas_used:
            query.update(("forgetting", "retention", "incremental"))
        if "distillation" in areas_used:
            query.update(("distill", "teacher", "student"))
        def score(url):
            terms = pool[url][0]
            words = re.findall(r"[a-z0-9]+", pool[url][1]["title"].lower())
            phrase_matches = len(phrases.intersection(zip(words, words[1:])))
            boost = (1 + len(areas_used.intersection(pool[url][1]["topics"]))) * (1 + 3*phrase_matches)
            return boost * sum(math.log((len(pool)+1)/(frequencies[t]+1)) for t in sorted(query & terms))/math.sqrt(len(terms) or 1)
        ranked = sorted((u for u in pool if u not in urls and anchors & pool[u][0] and len(query & pool[u][0]) >= 2
                         and (not areas_used or areas_used.intersection(pool[u][1]["topics"]))),
                        key=lambda u: (-score(u), u))
        selected = urls + ranked[:4]
        papers = [dict(pool[url][1], linked=url in urls, overlap=sorted(query & pool[url][0])) for url in selected]
        return dict(fixture=False, papers=papers, areas=areas, snapshot=run[0], through=run[1],
                    searched=len(pool), references=matched)


class ProjectBackend:
    def __init__(self, record):
        self.record = record

    def generate(self, role, instruction, context):
        papers = context["scout"]["papers"]
        linked = [p for p in papers if p["linked"]]
        if role == "topics":
            counts = Counter(t for p in linked for t in p["topics"])
            areas = context["scout"]["areas"]
            if not counts:
                raise ValueError("No research area assigned to these sources in the local inventory.")
            topics = [dict(topic_id=t, name=areas[t][0], description=areas[t][1],
                           paper_ids=[p["paper_id"] for p in papers if t in p["topics"]])
                      for t, _ in counts.most_common()]
            return {"topics": topics, "extracts": [
                dict(paper_id=p["paper_id"],
                     method=extract(p["abstract"], r"\b(propose|introduce|present|develop|design|framework|approach)\b"),
                     finding=extract(p["abstract"], r"\b(outperforms?|results|improves?|achieves?|experiments|demonstrate)\b"))
                for p in papers]}
        topic = context["topics"]["topics"][0]["topic_id"]
        if topic not in PROBES:
            raise ValueError("No robustness probe defined for this topic.")
        change, metric, direction = PROBES[topic]
        r = self.record
        if role == "gaps":
            evidence = []
            for p, ex in zip(linked, context["topics"]["extracts"]):
                passage = ex["finding"] or ex["method"] or re.split(r"(?<=[.!?])\s+", p["abstract"].strip())[0]
                evidence.append(dict(paper_id=p["paper_id"], passage=passage))
            question = r.get("question") or f"Does the comparison hold when we {change}?"
            return {"gaps": [dict(gap_id=r.get("gapId") or r["id"]+"-"+topic, topic_id=topic, question=question,
                                  evidence=evidence, novelty_scope="Local abstract search only",
                                  uncertainty="Proposed stress test. Check full papers and competing work before claiming a gap.")]}
        if role == "scientist":
            source = linked[0]["title"]
            baseline = linked[1]["title"] if len(linked)>1 else "the strongest reproducible comparator in "+source
            if r.get("test") and r.get("question") and r.get("hypothesis"):
                return {"saved_protocol": True, "idea": dict(
                    idea_id=r["id"], gap_id=context["gaps"]["gaps"][0]["gap_id"],
                    title=r["title"], hypothesis=r["hypothesis"], method=r["test"],
                    baseline="Verify a matched baseline against "+baseline+".",
                    dataset_plan="Confirm dataset version, split and leakage checks.",
                    metric=r.get("metric") or "Verify the primary measure in the protocol.",
                    compute_budget="Confirm hardware, GPU-hours and cost.",
                    disconfirming_result="Verify the rejection criterion in the protocol.")}
            return {"original": r.get("hypothesis") or r.get("notes") or r["title"],
                    "idea": dict(idea_id=r["id"], gap_id=context["gaps"]["gaps"][0]["gap_id"],
                title="Robustness check · "+r["title"],
                hypothesis=f"The proposed method will have a {direction} {metric} than the comparator under the changed condition.",
                method=f"Evaluate both methods on identical inputs before and after this change — {change}. Match compute and data. Use three paired seeds and bootstrap paired differences.",
                baseline="Compare against "+baseline+". Verify task compatibility first.",
                dataset_plan="Use a held-out split from "+source+". Pin the dataset version and exclude train/test overlap before running.",
                metric=metric, compute_budget="Proposed cap of 12 runs, two methods × two conditions × three seeds. Estimate GPU-hours before launch.",
                disconfirming_result="The paired difference favors the comparator or its 95% interval includes zero.")}
        if role == "critic":
            config = r.get("config") or {}
            protocol = r.get("test") or r.get("notes") or ""
            checks = {"matched control": r"matched|equal|identical|same budget",
                      "held-out split": r"held.out|test split|unseen",
                      "uncertainty": r"bootstrap|confidence interval|standard error|paired seeds",
                      "rejection criterion": r"reject|disconfirm|falsif|stop if"}
            missing = [k for k, pattern in checks.items() if not re.search(pattern, protocol, re.I)]
            gates = dict(evidence=all(x["method"] or x["finding"] for x in context["topics"]["extracts"][:len(linked)]),
                         novelty=False, falsifiability="rejection criterion" not in missing, baseline=False, feasibility=False)
            issues = ["Check the closest retrieved studies for the same intervention and metric.",
                      "Reproduce a comparable baseline on the same split and verify the metric applies.",
                      "Verify the protocol against the recorded budget." if config.get("cost") else
                      "Estimate GPU-hours and cost on the chosen hardware before running."]
            if missing:
                issues.insert(0, "No explicit wording detected in the saved protocol for "+", ".join(missing)+". Check before proceeding.")
            if not gates["evidence"]:
                issues.insert(0, "Read the source methods. An abstract had no identifiable method or finding.")
            return dict(idea_id=r["id"], verdict="revise", gates=gates, issues=issues,
                        rationale="Check the protocol and source evidence before running. A search of abstracts cannot establish novelty.")
        raise ValueError("Unknown review stage")


def review(path, inventory, action, data):
    store = Store(path)
    with closing(store.db) as db:
        db.executescript("""
          CREATE TABLE IF NOT EXISTS project_reviews(
            run_id TEXT PRIMARY KEY REFERENCES runs(id), project TEXT REFERENCES projects(id),
            kind TEXT, record TEXT, version INTEGER,
            FOREIGN KEY(kind,record,version) REFERENCES revisions(kind,id,version));
          CREATE INDEX IF NOT EXISTS reviews_by_project ON project_reviews(project);
        """)
        project = data["project"]
        if action == "run-review":
            kind, key = data["kind"], data["id"]
            if kind not in ("idea-drafts", "experiments"):
                raise ValueError("Select a draft or experiment.")
            row = db.execute("SELECT version,payload FROM latest WHERE project=? AND kind=? AND id=?",
                             (project, kind, key)).fetchone()
            if not row or row[0] != data["version"]:
                raise ValueError("Record changed. Reload before running a review.")
            record = json.loads(row[1])
            run_id = store.create(fixture=False)
            with db:
                db.execute("INSERT INTO project_reviews VALUES(?,?,?,?,?)", (run_id, project, kind, key, row[0]))
            Orchestrator(store, Discovery(record, inventory), ProjectBackend(record), max_revisions=0).execute(run_id)
        result = []
        for run_id, kind, key, version in db.execute(
                "SELECT run_id,kind,record,version FROM project_reviews WHERE project=? ORDER BY rowid DESC", (project,)):
            result.append(dict(run=store.run(run_id), kind=kind, id=key, version=version, events=store.events(run_id)))
        return result
