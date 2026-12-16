"""Build a paired, main-track proceedings index without modifying the original inventory."""
import argparse
from collections import Counter
from contextlib import closing
from pathlib import Path
import json
import re
import sqlite3
import subprocess
import tempfile

if __package__:
    from . import discovery_sources as sources
    from .research_areas import research_areas
else:
    import discovery_sources as sources
    from research_areas import research_areas

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "research-inventory"
FEED = DATA / "discovery"
FILES = {
    "acl25.xml": "https://raw.githubusercontent.com/acl-org/acl-anthology/master/data/xml/2025.acl.xml",
    "emnlp25.xml": "https://raw.githubusercontent.com/acl-org/acl-anthology/master/data/xml/2025.emnlp.xml",
    "icml25.html": "https://proceedings.mlr.press/v267/",
    "icml25.bib": "https://proceedings.mlr.press/v267/assets/bib/bibliography.bib",
}


def proceedings(inventory):
    for source in ("acl", "emnlp"):
        for p in getattr(sources, source)((FEED / (source+"25.xml")).read_bytes()):
            yield dict(p, source=source)
    for p in sources.pmlr(("v267", "2025", (FEED/"icml25.html").read_bytes(), (FEED/"icml25.bib").read_bytes())):
        yield dict(p, source="pmlr")
    with closing(sqlite3.connect(inventory.resolve().as_uri()+"?mode=ro", uri=True)) as db:
        db.row_factory = sqlite3.Row
        run = db.execute("SELECT max(id) FROM discovery_runs WHERE status='complete'").fetchone()[0]
        names = {}
        for pid, name in db.execute("SELECT paper_id,name FROM paper_authors JOIN authors ON author_id=id ORDER BY position"):
            names.setdefault(pid, []).append(name)
        for row in db.execute("""
            SELECT d.id,d.title,d.url,d.venue,d.published,d.catalog_id,s.external_id AS key,s.source,s.doi,a.abstract
            FROM discovery_papers d JOIN source_provenance s ON s.paper_id=d.id AND s.url=d.url
            LEFT JOIN paper_abstracts a ON a.paper_id=d.id
            WHERE d.run_id=? AND d.status='proceedings' AND NOT d.possible_duplicate
        """, (run,)):
            yield dict(row, authors=names.get(row["id"], []))


def venue(p):
    if p["key"] == p["url"] and p["source"] == "pmlr" and re.fullmatch(
        r"https://proceedings\.mlr\.press/v(?:267|306)/[a-z0-9-]+\.html", p["url"]
    ):
        return "ICML"
    if (re.fullmatch(r"202[56]\.(acl-(long|short)|emnlp-main)\.[1-9]\d*", p["key"])
            and p["source"] == p["key"][5:].split("-")[0]
            and p["url"] == "https://aclanthology.org/"+p["key"]+"/"
            and p["doi"] in ("10.18653/"+p["key"], "10.18653/v1/"+p["key"])):
        return p["source"].upper()


def build(inventory, target):
    evidence = DATA/"phase3/evidence.json"
    pdfs = {p["url"]: p for p in json.loads(evidence.read_text())["papers"]} if evidence.exists() else {}
    prior = DATA/"phase3/novelty.json"
    checks = {p["source_hash"]: p for p in json.loads(prior.read_text())["rows"]} if prior.exists() else {}
    counts = Counter()
    with closing(sqlite3.connect(target)) as db, db:
        db.execute("CREATE TABLE papers(id TEXT PRIMARY KEY,url TEXT UNIQUE,summary TEXT,body TEXT)")
        for p in proceedings(inventory):
            conf = venue(p)
            if not conf:
                continue
            year = p["published"][:4]
            counts[conf+year] += 1
            ref = pdfs.get(p["url"], {})
            classified = research_areas(p["title"], p["abstract"])
            topics = list(dict.fromkeys(classified + ref.get("areas", [])))
            key = "pub-"+p["url"][8:].rstrip("/").replace("/", "-")
            summary = dict(id=key, title=p["title"], date=p["published"], venue=p["venue"],
                           conference=conf, classified=classified, topics=topics, url=p["url"], authors=", ".join(p["authors"]),
                           full=bool(ref), doi=p["doi"], catalog=p.get("catalog_id"))
            body = dict(abstract=p["abstract"] or "", evidence=ref.get("evidence", {}),
                        prior=checks.get(ref.get("sha256")), source=p["source"], external_id=p["key"])
            db.execute("INSERT INTO papers VALUES(?,?,?,?)",
                       (key,p["url"],json.dumps(summary,ensure_ascii=False),json.dumps(body,ensure_ascii=False)))
        if len(counts) != 6:
            raise ValueError("Need both years for each conference")
    return counts


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--fetch",action="store_true")
    parser.add_argument("--inventory",type=Path,default=DATA/"phase2/compact.db")
    args = parser.parse_args()
    FEED.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=FEED) as temp:
        if args.fetch:
            for name, url in FILES.items():
                tmp = Path(temp)/name
                subprocess.run(["curl","-q","-fsSL","--max-time","90",url,"-o",str(tmp)],check=True)
                tmp.replace(FEED/name)
        temp_db = Path(temp)/"index.db"
        print(build(args.inventory,temp_db))
        temp_db.replace(FEED/"index.db")
