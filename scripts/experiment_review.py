"""Create versioned study protocols and run independent offline judges."""

import argparse
import hashlib
import json
from pathlib import Path
import sqlite3

if __package__:
    from . import inventory, local_judge
else:
    import inventory
    import local_judge

DEFAULT_MODELS = ("Qwen/Qwen2.5-1.5B-Instruct", "meta-llama/Llama-3.2-1B-Instruct")
FIELDS = ("design", "controls", "split", "analysis", "stop", "artifacts", "open_items")


def encoded(obj):
    return json.dumps(obj, sort_keys=True, ensure_ascii=False)


def prepare(db, plans):
    cases = {}
    with db:
        for key, protocol in plans.items():
            if not isinstance(protocol, dict) or any(
                not isinstance(protocol.get(k), str) or not protocol[k].strip()
                for k in FIELDS
            ):
                raise ValueError("Incomplete experiment design for " + key)
            row = db.execute(
                """SELECT i.title,i.details,n.status,n.prior_url,n.matches FROM ideas i
                    JOIN novelty_reviews n ON n.idea_id=i.id WHERE i.id=?""",
                (key,),
            ).fetchone()
            if not row:
                raise ValueError("Import the proposal first: " + key)
            evidence = [
                dict(r)
                for r in db.execute(
                    """SELECT p.title,p.url,e.role,e.passage
                FROM proposal_evidence e JOIN discovery_papers p ON e.paper_id=p.id
                JOIN paper_abstracts a ON a.paper_id=p.id
                WHERE e.idea_id=? AND instr(a.abstract,e.passage)>0 ORDER BY e.role""",
                    (key,),
                )
            ]
            if len(evidence) != 2:
                raise ValueError("Missing source evidence for " + key)
            packet = dict(
                idea_id=key,
                title=row["title"],
                proposal=json.loads(row["details"]),
                plan=protocol,
                novelty=row["status"],
                prior_url=row["prior_url"],
                evidence=evidence,
                matches=json.loads(row["matches"]),
                rubric=local_judge.RUBRIC,
                version=1,
            )
            digest = hashlib.sha256(encoded(packet).encode()).hexdigest()
            db.execute(
                "INSERT OR IGNORE INTO experiment_plans(fingerprint,idea_id,packet) VALUES (?,?,?)",
                (digest, key, encoded(packet)),
            )
            cases[digest] = packet
    return cases


def score(review):
    scores = review["scores"]
    if set(scores) != set(local_judge.RUBRIC) or any(
        type(v) is not int or not 0 <= v <= 4 for v in scores.values()
    ):
        raise ValueError("Invalid judge scores")
    if not isinstance(review["critique"], str) or not review["critique"].strip():
        raise ValueError("Missing critique")
    return sum(local_judge.RUBRIC[k][0] * v / 4 for k, v in scores.items())


def run_models(db, cases, models):
    for model in dict.fromkeys(models):
        todo = {}
        for digest, p in cases.items():
            if db.execute(
                "SELECT 1 FROM experiment_decisions WHERE fingerprint=?", (digest,)
            ).fetchone():
                continue
            if not db.execute(
                "SELECT 1 FROM experiment_reviews WHERE fingerprint=? AND model=?",
                (digest, model),
            ).fetchone():
                todo[digest] = encoded(
                    {
                        k: p[k]
                        for k in ("title", "proposal", "plan", "novelty", "evidence")
                    }
                )
        if not todo:
            continue
        for digest, review in local_judge.judge(model, todo):
            review["total"] = score(review)
            with db:
                db.execute(
                    "INSERT INTO experiment_reviews VALUES (?,?,?)",
                    (digest, model, encoded(review)),
                )
            print(model, cases[digest]["idea_id"], review["total"], flush=True)


def assess(db, digest):
    packet = json.loads(
        db.execute(
            "SELECT packet FROM experiment_plans WHERE fingerprint=?", (digest,)
        ).fetchone()[0]
    )
    reviews = [
        json.loads(r[0])
        for r in db.execute(
            "SELECT review FROM experiment_reviews WHERE fingerprint=? ORDER BY model",
            (digest,),
        )
    ]
    check = db.execute(
        "SELECT * FROM scientific_checks WHERE fingerprint=?", (digest,)
    ).fetchone()
    decision = db.execute(
        "SELECT * FROM experiment_decisions WHERE fingerprint=?", (digest,)
    ).fetchone()
    totals = [score(r) for r in reviews]
    low = [k for k in local_judge.RUBRIC if any(r["scores"][k] < 3 for r in reviews)]
    concerns = []
    if len({r.get("revision") or r["model"] for r in reviews}) < 2:
        concerns.append("Two independent checkpoint reviews are required.")
    if totals and min(totals) < 85:
        concerns.append("At least one judge scored the proposal below 85/100.")
    if low:
        concerns.append("Below 3/4 on " + ", ".join(low) + ".")
    if any(len(set(r["scores"].values())) == 1 for r in reviews):
        concerns.append(
            "A judge assigned the same rating to every criterion. Check calibration before interpreting the total."
        )
    if not check:
        concerns.append(
            "Scientific review needed for novelty, evidence and unresolved protocol choices."
        )
        if packet["novelty"] == "overlap":
            concerns.append("Investigate the flagged prior-work overlap.")
    if decision:
        state = {"approve": "approved", "reject": "rejected"}[decision["decision"]]
    elif len(reviews) < 2:
        state = "awaiting judges"
    elif concerns:
        state = "revise"
    else:
        state = "review ready"
    return dict(
        fingerprint=digest,
        packet=packet,
        reviews=reviews,
        concerns=concerns,
        state=state,
        check=dict(check) if check else None,
        decision=dict(decision) if decision else None,
        mean=round(sum(totals) / len(totals), 2) if totals else None,
        spread=max(totals) - min(totals) if len(totals) > 1 else None,
    )


def record(db, digest, action, actor, reason):
    if not actor or not reason or not actor.strip() or not reason.strip():
        raise ValueError("Supply a named reviewer and a reason")
    with db:
        db.execute("BEGIN IMMEDIATE")
        result = assess(db, digest)
        if result["decision"]:
            raise ValueError("This version already has a decision")
        if action == "check":
            db.execute(
                "INSERT INTO scientific_checks(fingerprint,reviewer,findings) VALUES (?,?,?)",
                (digest, actor, reason),
            )
        else:
            if action == "approve" and result["state"] != "review ready":
                raise ValueError("Resolve all review concerns before approval")
            db.execute(
                "INSERT INTO experiment_decisions(fingerprint,actor,reason,decision) VALUES (?,?,?,?)",
                (digest, actor, reason, action),
            )


def export(db, cases, out):
    from html import escape

    notes = json.loads(
        (inventory.REGISTRY / "protocol-review-notes.json").read_text(encoding="utf8")
    )
    results = [dict(assess(db, key), design_note=notes.get(key)) for key in cases]
    out.mkdir(exist_ok=True, parents=True)
    (out / "reviews.json").write_text(
        json.dumps(results, indent=2, ensure_ascii=False), encoding="utf8"
    )
    page = """<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
    <title>Experiment reviews · ResearchOS</title>
    <style>body{font:16px/1.6 system-ui;color:#163c35;background:#f6f7f4;margin:3rem auto;max-width:960px;width:90%;overflow-wrap:anywhere}
    h1{font:40px Georgia}section{background:white;border:1px solid #d4e2db;border-radius:14px;padding:5%;margin:20px 0}
    a{color:#096859}td,th{text-align:left;padding:6px;border-bottom:1px solid #ddd}table{width:100%;table-layout:fixed}
    summary{cursor:pointer;font-weight:bold}small{color:#486863}strong{color:#884610}p{margin:10px 0}</style>
    <a href="index.html">← Research inventory</a><h1>Experiment reviews</h1>
    <p>Proposed experiments. Ratings range from 0 (absent) to 4 (exceptional). The total weights each rating by its maximum points.
    Questions below each judge are rubric prompts selected by score. Codex design notes are separate. Scores alone cannot approve a study.</p>"""
    for r in results:
        p = r["packet"]
        key = escape(p["idea_id"])
        page += f'<section id="{key}"><strong>{escape(r["state"].upper())}</strong><h2><a href="idea-{key}.html">{escape(p["title"])}</a></h2>'
        page += f'<small>Version {r["fingerprint"]}</small>'
        for concern in r["concerns"]:
            page += "<p>" + escape(concern) + "</p>"
        if r["design_note"]:
            page += (
                "<h3>Codex design review</h3><p>" + escape(r["design_note"]) + "</p>"
            )
        reviews = r["reviews"]
        if reviews:
            page += f'<h3>Average {r["mean"]}/100</h3>'
            if r["spread"] is not None:
                page += f'<p>Score range spans {r["spread"]} points.</p>'
            page += (
                "<table><tr><th>Criterion</th><th>Weight</th>"
                + "".join(f"<th>Judge {n+1}</th>" for n in range(len(reviews)))
                + "</tr>"
            )
            for name, (weight, _) in p["rubric"].items():
                page += (
                    f"<tr><td>{name.capitalize()}</td><td>{weight}</td>"
                    + "".join(f'<td>{v["scores"][name]}/4</td>' for v in reviews)
                    + "</tr>"
                )
            page += (
                "<tr><th>Total</th><th>100</th>"
                + "".join(f"<th>{score(v)}</th>" for v in reviews)
                + "</tr></table>"
            )
            for n, v in enumerate(reviews, 1):
                page += f'<h3>Judge {n} · {escape(v["model"])}</h3><p>{escape(v["critique"])}</p>'
        page += "<details open><summary>Experiment protocol</summary>"
        for name in FIELDS:
            page += f'<p><b>{name.replace("_"," ").capitalize()}</b> · {escape(p["plan"][name])}</p>'
        page += "</details>"
        for event in [r["check"], r["decision"]]:
            if event:
                page += (
                    "<p>"
                    + escape(
                        " · ".join(
                            str(v) for k, v in event.items() if k != "fingerprint"
                        )
                    )
                    + "</p>"
                )
        page += "</section>"
    (out / "reviews.html").write_text(page + "</html>", encoding="utf8")
    inventory.export(inventory.report(db), out)
    for r in results:
        print(r["packet"]["idea_id"], r["state"], r["mean"], r["fingerprint"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", default="research.db")
    parser.add_argument("--out", type=Path, default=Path("research-inventory"))
    parser.add_argument(
        "--plans", type=Path, default=inventory.REGISTRY / "experiment-plans.json"
    )
    parser.add_argument("--models", nargs="+", default=DEFAULT_MODELS)
    parser.add_argument(
        "action", choices=["prepare", "judge", "check", "approve", "reject"]
    )
    parser.add_argument("--version")
    parser.add_argument("--actor")
    parser.add_argument("--reason")
    args = parser.parse_args()
    db = inventory.connect(args.db)
    try:
        cases = prepare(db, json.loads(args.plans.read_text(encoding="utf8")))
        if args.action == "judge":
            try:
                run_models(db, cases, args.models)
            except Exception:
                export(db, cases, args.out)
                raise
        elif args.action != "prepare":
            if args.version not in cases:
                parser.error("Select a current full version fingerprint")
            record(db, args.version, args.action, args.actor, args.reason)
        export(db, cases, args.out)
    except (ValueError, sqlite3.IntegrityError, ImportError, OSError) as exc:
        parser.error(str(exc))
    finally:
        db.close()


if __name__ == "__main__":
    main()
