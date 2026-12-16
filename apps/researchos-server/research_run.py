"""Durable, bounded research runs. Only the user can turn a result into a draft."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path
import json
import os
import re
import sqlite3
import subprocess
import sys
import threading
import time
import uuid
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from xml.etree import ElementTree

import discovery_api
import synthesis
from scripts.evidence_selector import MODEL, REVISION

STEPS = ["Select papers", "Read sources", "Compare evidence", "Check prior work",
         "Generate and critique", "Human review"]
SOURCES = ("OpenAlex", "Semantic Scholar", "arXiv")


def search(source, query):
    urls = {
        "OpenAlex": "https://api.openalex.org/works?"+urlencode(
            dict(search=query, per_page=3, select="id,title,publication_year")),
        "Semantic Scholar": "https://api.semanticscholar.org/graph/v1/paper/search?"+urlencode(
            dict(query=query, limit=3, fields="title,year,url")),
        "arXiv": "https://export.arxiv.org/api/query?"+urlencode(
            dict(search_query="all:"+query, max_results=3))}
    try:
        with urlopen(Request(urls[source], headers={"User-Agent": "ResearchOS/1.0"}), timeout=7) as response:
            data = response.read(500000)
        if source == "arXiv":
            entries = ElementTree.fromstring(data).findall("{*}entry")
            rows = [(r.findtext("{*}title"), r.findtext("{*}id"), r.findtext("{*}published","")[:4])
                    for r in entries]
        elif source == "OpenAlex":
            rows = [(r["title"],r["id"],r["publication_year"]) for r in json.loads(data)["results"]]
        else:
            rows = [(r["title"],r["url"],r["year"]) for r in json.loads(data)["data"]]
        hits = [dict(title=t, url=u.replace("http://","https://",1), year=y)
                for t,u,y in rows if isinstance(t,str) and t and isinstance(u,str) and re.match(r"https?://(?:www\.)?(?:openalex\.org|semanticscholar\.org|arxiv\.org)/",u)]
        return dict(source=source, hits=hits, available=True)
    except (OSError, ValueError, ElementTree.ParseError, KeyError, TypeError):
        return dict(source=source, hits=[], available=False)


def rank(report):
    papers = {p["id"]: p for p in report["papers"]}
    for q in report["questions"]:
        a,b = (papers[k] for k in q["keys"])
        pair = next(p for p in report["pairs"] if set(p["ids"])==set(q["keys"]))
        q["support"] = [name for name,ok in [
            ("Both methods have PDF excerpts", all(p["fields"]["method"].get("page") for p in (a,b))),
            ("Shared benchmark mention", bool(q["benchmarks"])),
            ("Shared metric mention", bool(pair["shared"]["metrics"])),
            ("Explicit limitation", q["field"]=="limitations")] if ok]
        q["scope"] = " ".join((pair["concepts"] or q["benchmarks"] or pair["terms"])[:2])+" "+q["label"]
    report["questions"].sort(key=lambda q:(q["blocked"],-len(q["support"]),q["id"]))
    return [q for q in report["questions"] if not q["blocked"]][:2]


def generate(report, candidates):
    papers = {p["id"]: p for p in report["papers"]}
    cases = []
    for q in candidates:
        a,b = (papers[k] for k in q["keys"])
        cases.append(dict(A=a["title"]+" "+a["fields"]["method"]["text"][:460],
                          B=b["title"]+" "+b["fields"]["method"]["text"][:460],
                          cue=a["fields"][q["field"]]["text"][:360], question=q["question"],
                          possible_overlap=[r["passage"][:240] for r in q["prior"][:2]]))
    if not cases:
        return
    python = os.environ.get("RESEARCHOS_MODEL_PYTHON",sys.executable)
    try:
        result = subprocess.run([python,str(Path(__file__).with_name("research_model.py"))],
            input=json.dumps(cases), text=True, capture_output=True, timeout=360, check=True)
        answers = json.loads(result.stdout)
        if not isinstance(answers,list) or len(answers)!=len(cases) or not all(isinstance(a,str) for a in answers):
            raise ValueError()
    except subprocess.TimeoutExpired as exc:
        report["warnings"].append(f"Local inference timed out after {exc.timeout} seconds. Showing rule-based proposals.")
        return
    except (OSError, subprocess.SubprocessError, ValueError):
        report["warnings"].append("Local inference failed. Check the model interpreter and cached weights. Showing rule-based proposals.")
        return
    for q,text in zip(candidates,answers):
        match = re.fullmatch(r"\s*Hypothesis:\s*(.+?)\s+Objection:\s*(.+?)\s*",text,re.S|re.I)
        if not match or min(map(len,match.groups()))<20 or not text.strip().endswith((".","?","!")):
            report["warnings"].append("Incomplete model answer discarded for "+q["label"]+".")
            continue
        q["hypothesis"],q["objection"] = match.groups()
        q["model"] = MODEL
        q["revision"] = REVISION


def execute(spec, progress):
    ids=spec["ids"]
    warnings=[]
    progress(0,"Selected "+str(len(ids))+" papers")
    for i,key in enumerate(ids):
        progress(1,f"Reading paper {i+1} of {len(ids)}")
        try:
            discovery_api.request("read-pdf",dict(id=key))
        except (ValueError, OSError, sqlite3.Error):
            warnings.append(f"Paper {i+1} could not be read in full. Using available excerpts.")
    progress(2,"Matching methods, benchmarks and limitations")
    report=discovery_api.compare_papers(ids)
    report.update(warnings=warnings,run=spec)
    candidates=rank(report)
    progress(3,"Checking local overlap and searching public indexes")
    for q in candidates:
        with ThreadPoolExecutor(max_workers=3) as pool:
            q["external"]=list(pool.map(lambda source:search(source,q["scope"]), SOURCES))
    progress(4,"Proposing hypotheses with local Qwen" if candidates else "No eligible pair for inference")
    generate(report,candidates)
    return report


class Runs:
    def __init__(self,path):
        self.path=path
        self.lock=threading.Lock()
        with closing(sqlite3.connect(path)) as db, db:
            db.execute("""CREATE TABLE IF NOT EXISTS research_jobs(
                id TEXT PRIMARY KEY, created INTEGER, spec TEXT, step INTEGER, message TEXT,
                state TEXT, report TEXT)""")
            db.execute("UPDATE research_jobs SET state='interrupted',message='Server restarted. Retry this run.' WHERE state='running'")

    def request(self,action,data):
        with closing(sqlite3.connect(self.path,timeout=10)) as db:
            db.row_factory=sqlite3.Row
            if action=="research-jobs":
                key=data.get("id")
                rows=db.execute("SELECT * FROM research_jobs WHERE (? IS NULL OR id=?) ORDER BY created DESC LIMIT 30",(key,key))
                return [dict(dict(row),spec=json.loads(row["spec"]),steps=STEPS) for row in rows]
            ids=data.get("ids")
            if not (isinstance(ids,list) and 2<=len(ids)<=15 and
                    all(isinstance(k,str) and re.fullmatch(r"[\w.:-]{1,512}",k) for k in ids)
                    and len(set(ids))==len(ids)):
                raise ValueError("Choose 2–15 different papers.")
            spec=dict(ids=ids,scope=str(data.get("scope","Selected papers"))[:160])
            if not self.lock.acquire(False):
                raise ValueError("Research already running. Open saved runs to follow progress.")
            key=uuid.uuid4().hex
            try:
                with db:
                    db.execute("INSERT INTO research_jobs VALUES(?,?,?,0,'Starting','running',NULL)",
                               (key,time.time_ns()//1000000,json.dumps(spec)))
                threading.Thread(target=self.worker,args=(key,spec),daemon=True).start()
            except Exception:
                self.lock.release()
                raise
            return dict(id=key)

    def worker(self,key,spec):
        def progress(step,message,state="running",report=None):
            with closing(sqlite3.connect(self.path,timeout=15)) as db, db:
                db.execute("UPDATE research_jobs SET step=?,message=?,state=?,report=? WHERE id=?",
                           (step,message,state,report,key))
        try:
            report=execute(spec,progress)
            saved=synthesis.save(self.path,report)
            progress(5,"Ready for review","complete",saved["id"])
        except Exception as exc:
            progress(-1,"Research stopped ("+type(exc).__name__+"). Check the paper index and retry.","failed")
        finally:
            self.lock.release()
