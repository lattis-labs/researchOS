"""Prioritize full-text research questions. Never infer resolution from similarity."""

import argparse
from collections import defaultdict, Counter
from contextlib import closing
from html import escape
import json
from pathlib import Path
import sqlite3

if __package__:
    from . import paper_graph as graph
else:
    import paper_graph as graph


def confirmed(review, source, papers):
    """Require an explicit human comparison and a current, traceable result."""
    if review is None:
        return False
    prior = papers.get(review.get("prior_id"))
    if not prior or prior["id"] == source["id"]:
        raise ValueError("Resolution must cite a different inventory paper")
    for key in (
        "reviewer",
        "same_question",
        "comparable_conditions",
        "metric_and_result",
    ):
        if not isinstance(review.get(key), str) or not review[key].strip():
            raise ValueError("Missing review rationale for " + key)
    ref = prior["evidence"].get("findings")
    if (
        not ref
        or review.get("page") != ref["page"]
        or review.get("result") != ref["text"]
    ):
        raise ValueError("Resolution needs the exact indexed finding and PDF page")
    if (review.get("source_sha256"), review.get("prior_sha256")) != (
        source["sha256"],
        prior["sha256"],
    ):
        raise ValueError("Review is stale. Recheck both PDF versions")
    return True


def screen(papers, links, vectors, reviews):
    import numpy as np

    by_id = {p["id"]: p for p in papers}
    groups = defaultdict(list)
    for edge in links:
        if edge["kind"] == "lead":
            groups[edge["source"], edge["left"]].append(edge)
    keys = sorted(k for k in vectors if k[1] in ("method", "findings"))
    matrix = np.stack([vectors[k] for k in keys]) if keys else None
    rows = []
    for (pid, field), edges in sorted(groups.items()):
        source = by_id[pid]
        ref = source["evidence"][field]
        uid = f"{pid}-{field.replace(' ','-')}"
        reviewed = reviews.get(uid)
        if reviewed and reviewed.get("question") != ref["text"]:
            raise ValueError("Review refers to a different source passage")
        closed = confirmed(reviewed, source, by_id)
        scores = matrix @ vectors[pid, field]
        nearest = {}
        for (other, k), score in zip(keys, scores):
            if other != pid:
                nearest.setdefault(other, {})[k] = round(float(score), 5)
        linked = {e["target"] for e in edges}
        # Keep every graph lead plus the strongest additional findings, including
        # work whose method was absent from the original graph neighborhood.
        findings = sorted(
            (i for i in nearest if "findings" in nearest[i]),
            key=lambda i: (-nearest[i]["findings"], i),
        )
        candidates = linked | set(findings[:3])
        if closed:
            candidates.add(reviewed["prior_id"])
        related = [
            dict(id=i, linked=i in linked, similarity=nearest[i])
            for i in sorted(
                candidates, key=lambda i: (-nearest[i].get("findings", -1), i)
            )
        ]
        # Queue priorities are observable proxies, never acceptance probabilities.
        overlap = sorted(i for i in linked if nearest[i].get("findings", -1) >= 0.50)
        repeated = sum(
            float(v @ vectors[pid, field]) >= 0.60
            for (i, f), v in vectors.items()
            if i != pid and f == field
        )
        counts = source["evidence"]
        priority = dict(
            impact=min(2, repeated),
            feasibility=int("experimental setup" in counts)
            + int("comparison" in counts),
            evidence=int(ref["selection"] != "tied")
            + int(any(not e["tied"] for e in edges)),
        )
        state = "resolved" if closed else "check overlap" if overlap else "needs review"
        rows.append(
            dict(
                id=uid,
                source=pid,
                field=field,
                prior=related,
                overlap=overlap,
                status=state,
                novelty="unassessed" if not closed else "already addressed",
                priority=priority,
                score=sum(priority.values()),
                review=reviewed,
            )
        )
    if set(reviews) - {r["id"] for r in rows}:
        raise ValueError("Review contains an unknown question")
    return sorted(rows, key=lambda r: (r["status"] == "resolved", -r["score"], r["id"]))


def render(folder, rows, by_id, summary):
    def evidence(pid, field):
        p = by_id[pid]
        ref = p["evidence"].get(field)
        if not ref:
            return f"<p>No indexed {escape(field)} passage.</p>"
        path = graph.paper_text.pdf_file(folder, p["pdf"]).relative_to(folder)
        return f"""<p><b>{escape(field.title())}</b> · <a href="{path}#page={ref['page']}">PDF page {ref['page']}</a> · {escape(ref['selection'])}</p>
        <blockquote>{escape(ref['text'])}</blockquote>"""

    html = [
        """<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>ResearchOS · Gap review</title><style>
    body{margin:3rem auto;padding:0 5%;max-width:980px;background:#f4f6f2;color:#173733;font:16px/1.5 system-ui}
    h1{font:38px Georgia}details{padding:18px;background:white;border:1px solid #dae6dd;border-radius:12px;margin:12px 0}
    summary{cursor:pointer;font-weight:600}a{color:#006658}small{display:block;font-weight:400;color:#46665d}
    blockquote{margin:10px 0;border-left:3px solid #79baa8;padding-left:16px}input,select{font:inherit;max-width:100%;padding:8px;border-radius:7px;border:1px solid #adc4bb}
    section{border-top:1px solid #ceddd5;margin-top:20px}</style>
    <a href="graph.html">← Knowledge graph</a><h1>Research gap review</h1>""",
        f"<p>{summary['links']} leads · {len(rows)} source passages · {summary['resolved']} reviewed as resolved</p>",
        """<p>Check whether a prior study answers the same question with comparable data, baselines, metrics and constraints. A high similarity score calls for inspection. Novelty remains unassessed until reviewed.</p>
    <p>Review priority gives up to two points each for recurring language, an available experimental setup and comparison, and unambiguous passage selections. This ranks review effort only.</p>
    <input type="search" aria-label="Search" placeholder="Title, passage or paper ID">
    <select aria-label="Status"><option value="active">Open questions</option><option>check overlap</option><option>needs review</option><option>resolved</option></select>
    <output></output>""",
    ]
    for row in rows:
        pid = row["source"]
        p = by_id[pid]
        labels = " · ".join(f"{k} {v}/2" for k, v in row["priority"].items())
        html.append(
            f"""<details data-state="{row['status']}"><summary>#{pid} · {escape(p['title'])}
        <small>{row['status']} · {row['score']}/6 review priority · {labels}</small></summary>"""
        )
        html.append(evidence(pid, row["field"]))
        if row["review"]:
            html.append(
                "<p>Recorded decision</p><pre style='white-space:pre-wrap'>"
                + escape(json.dumps(row["review"], indent=2, ensure_ascii=False))
                + "</pre>"
            )
        for prior in row["prior"]:
            who = prior["id"]
            label = "Graph lead" if prior["linked"] else "Additional result match"
            scores = " · ".join(f"{k} {v:.3f}" for k, v in prior["similarity"].items())
            html.append(
                f"<section><h3>#{who} · {escape(by_id[who]['title'])}</h3><small>{label} · {scores}</small>"
            )
            html.extend(
                [evidence(who, "method"), evidence(who, "findings"), "</section>"]
            )
        html.append("</details>")
    html.append(
        """<script>
    const q=document.querySelector('input'),state=document.querySelector('select');
    function update(){let n=0;for(const el of document.querySelectorAll('details')){
    const ok=state.value==='active'?el.dataset.state!=='resolved':el.dataset.state===state.value;
    el.hidden=!ok||!el.textContent.toLowerCase().includes(q.value.toLowerCase());if(!el.hidden)n++}
    document.querySelector('output').textContent=n+' questions'}
    q.oninput=state.onchange=update;update()</script></html>"""
    )
    (folder / "gaps.html").write_text("".join(html), encoding="utf8")


def build(folder):
    report = graph.audit_evidence.audit(folder)
    papers = json.loads((folder / "evidence.json").read_text())["papers"]
    graph_data = json.loads((folder / "graph.json").read_text())
    if graph_data["summary"]["run"] != report["run"] or papers != [
        {k: v for k, v in p.items() if k != "local"} for p in graph_data["papers"]
    ]:
        raise ValueError("Rebuild the graph for the current evidence")
    with closing(
        sqlite3.connect((folder / "graph.db").resolve().as_uri() + "?mode=ro", uri=True)
    ) as db:
        vectors, _ = graph.embed(db, papers)
    review_file = folder / "resolutions.json"
    reviews = json.loads(review_file.read_text()) if review_file.exists() else {}
    rows = screen(papers, graph_data["links"], vectors, reviews)
    counts = Counter(r["status"] for r in rows)
    summary = dict(
        run=report["run"],
        papers=len(papers),
        questions=len(rows),
        links=sum(p["linked"] for r in rows for p in r["prior"]),
        resolved=counts["resolved"],
        overlap=counts["check overlap"],
    )
    (folder / "gaps.json").write_text(
        json.dumps(dict(summary=summary, questions=rows), indent=2, ensure_ascii=False),
        encoding="utf8",
    )
    render(folder, rows, {p["id"]: p for p in papers}, summary)
    print(summary)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=graph.ROOT)
    build(parser.parse_args().out)
