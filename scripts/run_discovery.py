"""Collect conference proceedings and optional LLM search feeds for private review."""

import argparse
from collections import Counter, defaultdict
from datetime import date, datetime, timezone
from html import escape
from http.client import HTTPException
import json
from pathlib import Path
import re
from urllib.error import HTTPError

if __package__:
    from . import inventory, discovery_sources as feeds
    from .scan_acl import normalized
    from .research_areas import TOPICS, research_areas
else:
    import inventory
    import discovery_sources as feeds
    from scan_acl import normalized
    from research_areas import TOPICS, research_areas

SCOPE = re.compile(r"\b(?:llms?|large language models?)\b", re.I)
CUES = {
    "problem": r"challenge|problem|struggle",
    "method": r"we (?:use|train|develop|design)",
    "contribution": r"we (?:introduce|propose|present|show)",
    "limitation": r"limitation|we fail|our (?:approach|method) cannot",
}


def classify(p, start, end, *, conference=False):
    if (
        not p["published"]
        or not p["title"]
        or not p["authors"]
        or not p["url"].startswith("https://")
    ):
        return False
    if p["kind"] == "proceedings-month":
        if not start[:7] <= p["published"] <= end[:7]:
            return False
    elif not start <= date.fromisoformat(p["published"]).isoformat() <= end:
        return False
    text = p["title"] + " " + p["abstract"]
    if not conference and not SCOPE.search(text):
        return False
    p["topics"] = research_areas(p["title"], p["abstract"])
    return True


def tokens(p):
    yield p["url"].rstrip("/")
    if p.get("doi"):
        yield "https://doi.org/" + p["doi"]
    if p["key"].startswith("https://openalex.org/"):
        yield p["key"]


def store(db, run, records):
    known = {}
    titles = set()
    for row in db.execute("SELECT id,title,url FROM papers WHERE active=1"):
        known[row["url"].rstrip("/")] = row["id"]
        if row["id"].startswith("oa-"):
            known["https://openalex.org/" + row["id"][3:]] = row["id"]
        titles.add(normalized(row["title"]))
    seen = {}
    editions = {}
    for source, p in records:
        keys = list(tokens(p))
        match = next((seen[k] for k in keys if k in seen), None)
        if match is None:
            catalog = next((known[k] for k in keys if k in known), None)
            title = normalized(p["title"])
            edition = None
            if p["edition"] in editions:
                edition = editions[p["edition"]]
            elif p["edition"]:
                name, year, url, first, last = p["edition"]
                db.execute("INSERT OR IGNORE INTO conferences VALUES (?)", (name,))
                db.execute(
                    """INSERT OR IGNORE INTO conference_editions
                  (conference,year,proceedings_url,event_start,event_end) VALUES (?,?,?,?,?)""",
                    p["edition"],
                )
                edition = db.execute(
                    "SELECT id FROM conference_editions WHERE conference=? AND year=? AND proceedings_url=?",
                    (name, year, url),
                ).fetchone()[0]
                editions[p["edition"]] = edition
            match = db.execute(
                """INSERT INTO discovery_papers
              (run_id,title,url,venue,published,date_kind,status,edition_id,catalog_id,possible_duplicate)
              VALUES (?,?,?,?,?,?,?,?,?,?)""",
                (
                    run,
                    p["title"],
                    p["url"],
                    p["venue"],
                    p["published"],
                    p["kind"],
                    p["status"],
                    edition,
                    catalog,
                    int(not catalog and title in titles),
                ),
            ).lastrowid
            titles.add(title)
            for i, name in enumerate(p["authors"]):
                # A name alone cannot identify the same person across publications.
                author = db.execute(
                    "INSERT INTO authors(name) VALUES (?)", (name,)
                ).lastrowid
                db.execute(
                    "INSERT INTO paper_authors VALUES (?,?,?)", (match, author, i)
                )
        for k in keys:
            seen[k] = match
        db.execute(
            "INSERT OR IGNORE INTO source_provenance VALUES (?,?,?,?,?)",
            (match, source, p["key"], p["url"], p["doi"]),
        )
        db.executemany(
            "INSERT OR IGNORE INTO research_topics VALUES (?,?)",
            [(match, t) for t in p["topics"]],
        )
        abstract = p["abstract"]
        if (
            abstract
            and db.execute(
                "INSERT OR IGNORE INTO paper_abstracts VALUES (?,?)", (match, abstract)
            ).rowcount
        ):
            for sentence in re.split(r"(?<=[.!?])\s+", abstract):
                for category, cue in CUES.items():
                    if re.search(cue, sentence, re.I):
                        db.execute(
                            "INSERT OR IGNORE INTO paper_contributions VALUES (?,?,?)",
                            (match, category, sentence),
                        )


def discover(db, end, sources, limit=50, cache=None, replay=False):
    start = inventory.window_start(end)
    with db:
        run = db.execute(
            "INSERT INTO discovery_runs(start_date,end_date,mode) VALUES (?,?,?)",
            (start.isoformat(), end.isoformat(), "replay" if replay else "live"),
        ).lastrowid
    records = []
    results = []
    for source in sources:
        fetched = included = 0
        try:
            raw = feeds.fetch(source, start, end, limit, cache, replay)
            conference = source in feeds.WEEKLY
            for batch in feeds.batches(source, raw):
                for p in batch:
                    fetched += 1
                    if classify(
                        p, start.isoformat(), end.isoformat(), conference=conference
                    ):
                        records.append((source, p))
                        included += 1
            limited = False
            if source == "openalex":
                limited = (
                    json.loads(raw).get("meta", {}).get("count", fetched) > fetched
                )
            elif not conference:
                limited = fetched >= limit
            results.append((run, source, "ok", fetched, included, int(limited), None))
        except (
            HTTPException,
            OSError,
            ValueError,
            KeyError,
            TypeError,
            AttributeError,
            OverflowError,
            feeds.ET.ParseError,
        ) as error:
            # Never persist request URLs that might contain API keys.
            message = (
                f"HTTP {error.code}"
                if isinstance(error, HTTPError)
                else type(error).__name__
            )
            if isinstance(error, HTTPError):
                error.close()
            state = "partial" if fetched else "failed"
            results.append(
                (run, source, state, fetched, included, int(bool(fetched)), message)
            )
    failures = sum(row[2] == "failed" for row in results)
    status = (
        "failed"
        if failures == len(results)
        else "partial" if any(r[2] != "ok" for r in results) else "complete"
    )
    priority = {
        "proceedings": 0,
        "venue-listed": 1,
        "indexed-published": 2,
        "preprint": 3,
        "unverified": 4,
    }
    try:
        with db:
            db.executemany(
                "INSERT INTO discovery_sources VALUES (?,?,?,?,?,?,?)", results
            )
            store(db, run, sorted(records, key=lambda row: priority[row[1]["status"]]))
            db.execute("UPDATE discovery_runs SET status=? WHERE id=?", (status, run))
    except Exception:
        with db:
            db.execute("UPDATE discovery_runs SET status='failed' WHERE id=?", (run,))
        raise
    return run


def render(db, run, out):
    meta = dict(
        db.execute("SELECT * FROM discovery_runs WHERE id=?", (run,)).fetchone()
    )
    sources = [
        dict(r)
        for r in db.execute("SELECT * FROM discovery_sources WHERE run_id=?", (run,))
    ]
    # Load each relationship once per run, avoiding a Cartesian product of authors and tags.
    by_id = {
        row["id"]: dict(row, authors=[], topics=[], sources=[], evidence={})
        for row in db.execute(
            """SELECT p.*,e.event_start,e.event_end,e.proceedings_url FROM discovery_papers p
            LEFT JOIN conference_editions e ON p.edition_id=e.id
            WHERE run_id=? ORDER BY published DESC,title,p.id""",
            (run,),
        )
    }
    for pid, name in db.execute(
        """SELECT p.id,a.name FROM discovery_papers p JOIN paper_authors pa ON p.id=pa.paper_id
        JOIN authors a ON a.id=pa.author_id WHERE p.run_id=? ORDER BY p.id,pa.position""",
        (run,),
    ):
        by_id[pid]["authors"].append(name)
    for pid, area in db.execute(
        """SELECT p.id,t.area_id FROM discovery_papers p JOIN research_topics t
        ON p.id=t.paper_id WHERE p.run_id=? ORDER BY p.id,t.area_id""",
        (run,),
    ):
        by_id[pid]["topics"].append(area)
    for row in db.execute(
        """SELECT s.* FROM discovery_papers p JOIN source_provenance s
        ON p.id=s.paper_id WHERE p.run_id=?""",
        (run,),
    ):
        by_id[row["paper_id"]]["sources"].append(dict(row))
    for pid, category, passage in db.execute(
        """SELECT p.id,c.category,c.passage FROM discovery_papers p JOIN paper_contributions c
        ON p.id=c.paper_id WHERE p.run_id=?""",
        (run,),
    ):
        by_id[pid]["evidence"][category] = passage
    papers = list(by_id.values())
    counts = Counter()
    months = defaultdict(Counter)
    for paper in papers:
        if paper["status"] == "proceedings" and not paper["possible_duplicate"]:
            counts.update(paper["topics"])
            months[paper["published"][:7]].update(paper["topics"])
    summary = dict(
        run=meta,
        feeds=sources,
        proceedings_topics=dict(counts.most_common()),
        monthly_proceedings=months,
        distinct_records=len(papers),
        with_abstract=db.execute(
            """SELECT COUNT(*) FROM paper_abstracts a
            JOIN discovery_papers p ON a.paper_id=p.id WHERE p.run_id=?""",
            (run,),
        ).fetchone()[0],
    )
    out.mkdir(exist_ok=True, parents=True)
    (out / "discovery.json").write_text(
        json.dumps(dict(summary, papers=papers), indent=2, ensure_ascii=False)
    )
    body = f"""<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
    <title>Discovery review</title><style>body{{max-width:920px;margin:3rem auto;padding:0 5%;font:17px/1.55 system-ui;color:#163431;background:#f6f7f3}}
    a{{color:#075e64}}article{{padding:1rem;margin:1rem 0;background:white;border-radius:12px}}small{{display:block}}</style>
    <a href="index.html">← Research inventory</a><h1>Discovery review</h1>
    <p>{meta['start_date']} through {meta['end_date']} · {meta['mode']} · {meta['status']}</p>
    <p>Conference feeds include all subjects. Search feeds are sampled. Month-only dates count when they overlap the window. Review candidates stay separate from the published inventory.</p>"""
    body += f"<p>{len(papers):,} distinct records · {summary['with_abstract']:,} with abstracts. OpenAlex venue counts reflect index coverage only.</p>"
    for s in sources:
        body += f"<div>{s['source']} · {s['status']} {s['error'] or ''} · {s['included']} included {'(page limit)' if s['limited'] and s['status']=='ok' else ''}</div>"
    body += "<h2>Proceedings by area</h2>" + escape(
        " · ".join(f"{k} ({v})" for k, v in counts.most_common())
        or "No matching proceedings"
    )
    body += "<h2>Monthly proceedings coverage</h2><p>Publication batches can create spikes. Missing months indicate no matching coverage.</p>"
    for month, topics in sorted(months.items()):
        body += (
            f"<p>{month} · "
            + escape(" · ".join(f"{k} ({v})" for k, v in topics.most_common()))
            + "</p>"
        )
    body += """<p>Topic labels come from keyword matches. ICML uses titles only. ACL also uses abstracts.
    Compare venues with care.</p><h2>Records</h2>
    <label>Filter records <input type="search" id="search" placeholder="Title, author, venue or area"></label>
    <select id="state" aria-label="Review status"><option value="">All records</option>
    <option>Review</option><option>Possible duplicate</option><option>In catalog</option></select>
    <output id="total"></output>"""
    for p in papers:
        label = (
            "In catalog"
            if p["catalog_id"]
            else "Possible duplicate" if p["possible_duplicate"] else "Review"
        )
        body += f"""<article data-state="{label}"><small>{label} · {escape(p['venue'])} · {p['status']} · {p['date_kind']} {escape(p['published'])}</small>
        <a href="{escape(p['url'])}">{escape(p['title'])}</a><small>{escape(', '.join(p['authors']))}</small>
        <small>{escape(', '.join(p['topics']) or 'Unclassified')}</small>"""
        if p["event_start"]:
            body += f"<small>Event {escape(p['event_start'])} to {escape(p['event_end'])}</small>"
        if p["evidence"]:
            body += "<details><summary>Suggested abstract passages</summary>"
            for category, quote in p["evidence"].items():
                body += f"<p>{escape(category)} · {escape(quote)}</p>"
            body += "</details>"
        body += "</article>"
    body += """<script>
    const search = document.getElementById('search'), state = document.getElementById('state');
    const rows = Array.from(document.querySelectorAll('article'), el => [el, el.textContent.toLowerCase()]);
    function filter() {
      const terms = search.value.toLowerCase().trim().split(/\\s+/);
      let count = 0;
      for (const [el, text] of rows) {
        el.hidden = (state.value && el.dataset.state !== state.value) || !terms.every(term => text.includes(term));
        if (!el.hidden) count++;
      }
      document.getElementById('total').textContent = count + ' records';
    }
    search.addEventListener('input', filter);
    state.addEventListener('change', filter);
    filter();
    </script>"""
    (out / "discovery.html").write_text(body + "</html>", encoding="utf8")
    return summary


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", default="research.db")
    parser.add_argument("--out", type=Path, default=Path("research-inventory"))
    parser.add_argument(
        "--as-of", type=date.fromisoformat, default=datetime.now(timezone.utc).date()
    )
    scope = parser.add_mutually_exclusive_group()
    scope.add_argument(
        "--conferences-only",
        action="store_true",
        help="Collect all conference feeds without keyword restrictions",
    )
    scope.add_argument(
        "--sources",
        nargs="+",
        choices=feeds.DAILY + feeds.WEEKLY,
        default=feeds.DAILY + feeds.WEEKLY,
    )
    parser.add_argument(
        "--intelligence",
        action="store_true",
        help="Analyze this run with the optional intelligence dependencies",
    )
    parser.add_argument(
        "--relevance",
        action="store_true",
        help="Rank private candidates using the optional semantic encoder",
    )
    parser.add_argument("--limit", type=int, default=50, help="Daily search feeds only")
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--save", type=Path)
    group.add_argument("--replay", type=Path)
    args = parser.parse_args()
    if not 1 <= args.limit <= 100:
        parser.error("Choose a limit from 1 to 100")
    Path(args.db).parent.mkdir(parents=True, exist_ok=True)
    db = inventory.connect(args.db)
    try:
        if not db.execute("SELECT 1 FROM snapshot").fetchone():
            inventory.sync(db, *inventory.load())
        run = discover(
            db,
            args.as_of,
            (
                feeds.WEEKLY
                if args.conferences_only
                else list(dict.fromkeys(args.sources))
            ),
            args.limit,
            args.replay or args.save,
            bool(args.replay),
        )
        summary = render(db, run, args.out)
        print(json.dumps(summary, indent=2))
        if (
            args.intelligence
            and db.execute(
                "SELECT 1 FROM discovery_papers WHERE run_id=? AND status='proceedings' AND possible_duplicate=0 LIMIT 1",
                (run,),
            ).fetchone()
        ):
            if __package__:
                from .intelligence import analyze
            else:
                from intelligence import analyze
            analyze(db, run, args.out)
        if args.relevance and summary["distinct_records"]:
            if __package__:
                from . import relevance
            else:
                import relevance
            print(json.dumps(relevance.analyze(db, run, args.out), indent=2))
        inventory.export(inventory.report(db, args.as_of), args.out)
        return {"complete": 0, "partial": 2, "failed": 1}[summary["run"]["status"]]
    finally:
        db.close()


if __name__ == "__main__":
    raise SystemExit(main())
