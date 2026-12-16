"""Local ResearchOS inventory. Run from the repository root with Python 3.11+."""

import argparse
import calendar
from datetime import date
from html import escape
import json
from pathlib import Path
import re
import sqlite3
import subprocess

if __package__:
    from .published_library import select_library
else:
    from published_library import select_library

HERE = Path(__file__).resolve().parent
REGISTRY = HERE.parent / "registry"


def connect(path):
    db = sqlite3.connect(path)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    db.executescript((HERE / "inventory.sql").read_text())
    return db


def load():
    snapshot = json.loads((REGISTRY / "openalex.json").read_text())
    evidence = json.loads((REGISTRY / "publications.json").read_text())
    papers = select_library(snapshot["papers"], evidence["works"], all_published=True)
    seeds = json.loads(
        subprocess.check_output(["node", HERE / "read_research_seeds.cjs"])
    )
    seeds["papers"].extend(
        json.loads((REGISTRY / "acl-papers.json").read_text())["papers"]
    )
    return snapshot["asOf"], papers, seeds


def save_idea(db, idea, origin):
    key = idea["id"]
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,99}", key) or not idea["title"].strip():
        raise ValueError("Use a lowercase slug and a nonempty title")
    if not idea["papers"]:
        raise ValueError("Each idea needs a source paper")
    details = {
        k: v for k, v in idea.items() if k not in ("id", "title", "topic", "papers")
    }
    db.execute(
        "INSERT INTO ideas VALUES (?,?,?,?,?)",
        (key, idea["title"], idea["topic"], origin, json.dumps(details)),
    )
    db.executemany(
        "INSERT INTO idea_papers VALUES (?,?)", [(key, p) for p in idea["papers"]]
    )


def sync(db, as_of, papers, seeds):
    """Replace the current snapshot atomically. Preserve local proposals and their sources."""
    with db:
        db.execute(
            "INSERT OR REPLACE INTO snapshot VALUES (1,?)",
            (date.fromisoformat(as_of).isoformat(),),
        )
        db.execute("DELETE FROM ideas WHERE origin IN ('paper','editorial')")
        db.execute("DELETE FROM paper_areas")
        db.execute("UPDATE papers SET active=0")
        for area in seeds["topics"]:
            db.execute(
                """INSERT INTO areas VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET
                          name=excluded.name, description=excluded.description""",
                (area["id"], area["name"], area["description"]),
            )
        aliases = {}
        by_url = {
            r["url"].rstrip("/"): r["id"]
            for r in db.execute("SELECT id,url FROM papers")
        }
        active = set()
        for source, rows in [("openalex", papers), ("editorial", seeds["papers"])]:
            for p in rows:
                if not p["url"].startswith("https://"):
                    raise ValueError("Invalid publication URL")
                if source == "openalex":
                    date.fromisoformat(p["date"])
                pid = by_url.setdefault(p["url"].rstrip("/"), p["id"])
                if p["id"] in aliases and aliases[p["id"]] != pid:
                    raise ValueError("Conflicting source ID")
                aliases[p["id"]] = pid
                if pid not in active:
                    active.add(pid)
                    db.execute(
                        """INSERT INTO papers VALUES (?,?,?,?,?,?,?,1)
                        ON CONFLICT(id) DO UPDATE SET title=excluded.title,url=excluded.url,
                        venue=excluded.venue,published=excluded.published,source=excluded.source,
                        kind=excluded.kind,active=1""",
                        (
                            pid,
                            p["title"],
                            p["url"],
                            p["venue"],
                            p["date"],
                            source,
                            p.get("kind", "Curated"),
                        ),
                    )
                    db.executemany(
                        "INSERT INTO paper_areas VALUES (?,?)",
                        [(pid, t) for t in p["topics"]],
                    )
                if source == "editorial":
                    save_idea(
                        db,
                        dict(
                            id="method-" + p["id"].replace(".", "-"),
                            title=p["title"],
                            topic=p["topics"][0],
                            papers=[pid],
                            summary=p["summary"],
                            method=p["method"],
                            question=p["question"],
                        ),
                        "paper",
                    )
        for idea in seeds["ideas"]:
            save_idea(
                db, dict(idea, papers=[aliases[k] for k in idea["papers"]]), "editorial"
            )


def window_start(end):
    year, month = divmod(end.year * 12 + end.month - 7, 12)
    return date(year, month + 1, min(end.day, calendar.monthrange(year, month + 1)[1]))


def report(db, end=None):
    row = db.execute("SELECT as_of FROM snapshot").fetchone()
    if not row:
        raise ValueError("Run sync first")
    end = end or date.fromisoformat(row[0])
    start = window_start(end)
    window = """ FROM papers p JOIN paper_areas pa ON p.id=pa.paper_id
                 WHERE p.active=1 AND p.source='openalex' AND p.published BETWEEN ? AND ? """
    dates = (start.isoformat(), end.isoformat())
    counts = dict(
        db.execute(
            "SELECT area_id,count(DISTINCT p.id)" + window + " GROUP BY area_id", dates
        )
    )
    areas = [
        dict(a, publications=counts.get(a["id"], 0))
        for a in db.execute("SELECT * FROM areas ORDER BY name")
    ]
    areas.sort(key=lambda a: -a["publications"])
    publications = {}
    for row in db.execute(
        "SELECT venue,published,area_id,p.id,title,url,kind"
        + window
        + " ORDER BY published DESC,venue,p.id,area_id",
        dates,
    ):
        entry = publications.setdefault(row["id"], dict(row, topics=[]))
        entry["topics"].append(row["area_id"])
        entry.pop("area_id", None)
    ideas = []
    for i in db.execute("SELECT * FROM ideas ORDER BY area_id,origin,title"):
        sources = db.execute(
            """SELECT p.id,title,url,active FROM papers p JOIN idea_papers ip
                                ON p.id=ip.paper_id WHERE idea_id=? ORDER BY p.id""",
            (i["id"],),
        )
        linked = [dict(p) for p in sources]
        review = db.execute(
            "SELECT * FROM novelty_reviews WHERE idea_id=?", (i["id"],)
        ).fetchone()
        extra = {}
        if review:
            linked.extend(
                dict(p)
                for p in db.execute(
                    """SELECT p.id,p.title,p.url,1 AS active,e.role,e.passage
                FROM proposal_evidence e JOIN discovery_papers p ON p.id=e.paper_id
                WHERE e.idea_id=? ORDER BY e.role DESC""",
                    (i["id"],),
                )
            )
            extra["review"] = dict(review, matches=json.loads(review["matches"]))
        area_ids = [i["area_id"]]
        if i["origin"] == "paper":
            area_ids = [
                r[0]
                for r in db.execute(
                    """SELECT area_id FROM paper_areas
                JOIN idea_papers USING(paper_id) WHERE idea_id=?""",
                    (i["id"],),
                )
            ]
        ideas.append(
            dict(
                i,
                area_ids=area_ids,
                details=json.loads(i["details"]),
                papers=linked,
                **extra,
            )
        )
    return dict(
        snapshot=row[0],
        start=dates[0],
        end=dates[1],
        areas=areas,
        publications=list(publications.values()),
        ideas=ideas,
    )


def export(data, folder):
    folder.mkdir(parents=True, exist_ok=True)

    def page(name, title, body):
        html = f"""<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>{escape(title)}</title>
<style>
body{{margin:3rem auto;padding:0 5%;max-width:900px;background:#f6f7f3;color:#163431;
font:17px/1.55 system-ui;overflow-wrap:anywhere}}h1,h2{{line-height:1.18;letter-spacing:-.03em}}
a{{color:#075e64;text-underline-offset:3px}}section{{background:white;padding:1.3rem;
border:1px solid #d9e3dc;border-radius:12px;margin:1rem 0}}small{{color:#486863}}
li{{margin:.6rem 0}}h2{{margin-top:.4rem}}nav{{display:flex;gap:1rem;flex-wrap:wrap}}
</style><main><small>RESEARCHOS &nbsp; / &nbsp; LOCAL INVENTORY</small>
<h1>{escape(title)}</h1>{body}</main></html>"""
        (folder / name).write_text(html, encoding="utf8")

    body = f"""<p>Published {data['start']} through {data['end']} · Snapshot {data['snapshot']}</p>
    <p>Areas ranked by distinct publications in the local OpenAlex sample. Papers can
    belong to several areas. Ideas span all dates and remain unverified.</p><nav>"""
    if (folder / "reviews.html").exists():
        body += '<a href="reviews.html">Experiment reviews →</a>'
    if (folder / "intelligence.html").exists():
        body += '<a href="intelligence.html">Research intelligence →</a>'
    if (folder / "relevance.html").exists():
        body += '<a href="relevance.html">Semantic review →</a>'
    if (folder / "discovery.html").exists():
        body += '<a href="discovery.html">Discovery review →</a>'
    for a in data["areas"]:
        body += f'<a href="#{escape(a["id"])}">{escape(a["name"])} ({a["publications"]})</a>'
    body += '</nav><p><a href="#venues">Conference publications ↓</a></p>'
    labels = {
        "paper": "Curated method summary",
        "editorial": "Editorial proposal",
        "generated": "Agent proposal",
        "team": "Team proposal",
    }
    for a in data["areas"]:
        body += f'<section id="{escape(a["id"])}"><h2>{escape(a["name"])}</h2>{escape(a["description"])}'
        if a["publications"]:
            body += "<details><summary>Browse publications</summary><ul>"
            for paper in data["publications"]:
                if a["id"] in paper["topics"]:
                    body += f'<li><a href="{escape(paper["url"])}">{escape(paper["title"])}</a> · {paper["published"]}</li>'
            body += "</ul></details>"
        ideas = [i for i in data["ideas"] if a["id"] in i["area_ids"]]
        if not ideas:
            body += "<p>No ideas recorded yet.</p>"
        for i in ideas:
            filename = "idea-" + i["id"] + ".html"
            label = labels[i["origin"]]
            body += f'<p><small>{label}</small><br><a href="{filename}">{escape(i["title"])}</a></p>'
            if a["id"] != i["area_id"]:
                continue
            content = f'<a href="index.html#{escape(a["id"])}">← {escape(a["name"])}</a><p>{label} · {i["id"]}</p>'
            for key, value in i["details"].items():
                if key == "related":
                    value = " • ".join(" — ".join(row) for row in value)
                if key != "key":
                    content += f"<section><h2>{escape(key.replace("_"," ").capitalize())}</h2>{escape(value)}</section>"
            if "review" in i:
                review = i["review"]
                notice = (
                    "Strong title overlap flagged"
                    if review["status"] == "overlap"
                    else "Novelty remains unverified"
                )
                content += f'<section><h2>{notice}</h2><p>Discovery run {review["run_id"]} · <a href="{escape(review["prior_url"])}">Prior work to check</a></p>'
                content += "<p>Closest local matches by weighted keyword overlap. Scores measure shared wording only. The two source papers are excluded.</p>"
                for m in review["matches"]:
                    url = m.get("url") or "idea-" + m["idea_id"] + ".html"
                    content += f'<p>{m["score"]:.2f} · <a href="{escape(url)}">{escape(m["title"])}</a> · {escape(m["kind"])}</p>'
                content += "</section>"
            content += "<h2>Source papers</h2>"
            for p in i["papers"]:
                archived = "" if p["active"] else " (archived)"
                content += f'<p><a href="{escape(p["url"])}">{escape(p["title"])}</a>{archived}</p>'
                if "passage" in p:
                    content += f'<small>{escape(p["role"].capitalize())} · Abstract excerpt</small><blockquote>{escape(p["passage"])}</blockquote>'
            page(filename, i["title"], content)
        body += "</section>"
    body += '<h2 id="venues">Conference publications</h2><p>Indexed publication dates only. Event and acceptance dates are unknown.</p>'
    for p in data["publications"]:
        if p["kind"] == "Proceedings":
            body += f'<section><small>{escape(p["venue"])} · {p["published"]}</small><p><a href="{escape(p["url"])}">{escape(p["title"])}</a></p>{escape(", ".join(p["topics"]))}</section>'
    page("index.html", "Research areas and ideas", body)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", default="research.db")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("sync", help="Import local sources and regenerate the report")
    commands.add_parser("report", help="Read the inventory as JSON")
    add = commands.add_parser("add", help="Record an unverified proposal")
    add.add_argument("id")
    add.add_argument("--area", required=True)
    add.add_argument("--paper", required=True, action="append")
    add.add_argument("--origin", choices=["team", "generated"], required=True)
    for field in ("title", "hypothesis", "baseline", "metric"):
        add.add_argument("--" + field, required=True)
    parser.add_argument("--out", type=Path, default=Path("research-inventory"))
    parser.add_argument("--as-of", type=date.fromisoformat)
    args = parser.parse_args()
    db = connect(args.db)
    try:
        if args.command == "sync":
            sync(db, *load())
        elif args.command == "add":
            details = {
                k: getattr(args, k).strip()
                for k in ("title", "hypothesis", "baseline", "metric")
            }
            if not all(details.values()):
                raise ValueError("Proposal fields cannot be blank")
            with db:
                save_idea(
                    db,
                    dict(
                        details,
                        id="local-" + args.id,
                        topic=args.area,
                        papers=args.paper,
                    ),
                    args.origin,
                )
        data = report(db, args.as_of)
        if args.command == "report":
            print(json.dumps(data, ensure_ascii=False, indent=2))
        else:
            export(data, args.out)
            print(
                f"{len(data['areas'])} areas, {len(data['ideas'])} ideas. Open {args.out / 'index.html'}"
            )
    except (ValueError, sqlite3.IntegrityError) as error:
        parser.error(str(error))
    finally:
        db.close()


if __name__ == "__main__":
    main()
