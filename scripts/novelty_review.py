"""Replay manually researched external comparisons against an exact gap snapshot."""

import argparse
from collections import Counter
from hashlib import sha256
from html import escape
import json
from pathlib import Path
from urllib.parse import urlparse

if __package__:
    from . import paper_text
else:
    import paper_text

REGISTRY = Path(__file__).resolve().parents[1] / "registry/novelty-review.json"
LABELS = {
    "partial": "Partial overlap",
    "related": "Related work",
    "scope": "Clarify question",
    "resolved": "Reviewed as resolved",
}
SITES = {
    "arxiv.org": "arXiv version",
    "aclanthology.org": "ACL Anthology",
    "proceedings.mlr.press": "PMLR",
}


def site(url):
    parsed = urlparse(url)
    if parsed.scheme != "https" or parsed.netloc not in SITES:
        raise ValueError("Unexpected source URL")
    return SITES[parsed.netloc]


def compare(gaps, papers, entries):
    records = {e["question_id"]: e for e in entries}
    if len(records) != len(entries) or set(records) != {g["id"] for g in gaps}:
        raise ValueError("External review must match the gap snapshot exactly")
    local = {p["id"]: p for p in papers}
    urls = {p["url"].rstrip("/") for p in papers}
    rows = []
    for g in gaps:
        e = records[g["id"]]
        p = local[g["source"]]
        ref = p["evidence"][g["field"]]
        if (
            e["id"] != p["id"]
            or e["source_hash"] != p["sha256"]
            or e["passage_hash"] != sha256(ref["text"].encode()).hexdigest()
        ):
            raise ValueError(f"Stale external review for {g['id']}")
        if (
            e["status"] not in ("partial", "related", "scope")
            or not e["rationale"].strip()
        ):
            raise ValueError("An external screen cannot confirm novelty or resolution")
        if e["url"].removesuffix(".pdf").rstrip("/") in urls:
            raise ValueError("Comparison already in inventory")
        if e.get("pdf"):
            site(e["pdf"])
        state = "resolved" if g["status"] == "resolved" else e["status"]
        rows.append(
            dict(
                **e,
                state=state,
                publication=site(e["url"]),
                paper=p["title"],
                field=g["field"],
                local_pdf=paper_text.pdf_file(Path("."), p["pdf"]).as_posix(),
                page=ref["page"],
                selection=ref["selection"],
                passage=ref["text"],
                local_overlap=g["overlap"],
                priority=g["score"],
            )
        )
    return sorted(
        rows,
        key=lambda r: (
            r["state"] in ("scope", "resolved"),
            not r["local_overlap"],
            -r["priority"],
            r["id"],
        ),
    )


def build(folder, registry=REGISTRY):
    batch = json.loads(registry.read_text())
    evidence = json.loads((folder / "evidence.json").read_text())
    gaps = json.loads((folder / "gaps.json").read_text())
    if gaps["summary"]["run"] != evidence["run"]:
        raise ValueError("Gap and evidence runs differ")
    rows = compare(gaps["questions"], evidence["papers"], batch["entries"])
    counts = dict(Counter(r["state"] for r in rows))
    options = "".join(
        f'<option value="{key}">{label} ({counts.get(key,0)})</option>'
        for key, label in LABELS.items()
    )
    html = [
        """<!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Prior work review · ResearchOS</title>
    <style>body{max-width:980px;padding:0 5%;margin:3rem auto;background:#f4f7f4;color:#173831;font:16px/1.52 system-ui}
    a{color:#086458}h1{font:40px Georgia;margin-bottom:0}summary{cursor:pointer;font-weight:600}
    details{border:1px solid #cfded6;background:white;border-radius:12px;padding:18px;margin:12px 0}
    blockquote{border-left:3px solid #76b9a9;padding-left:15px;margin:14px 0}
    small{display:block;color:#526d65;font-weight:400}input,select{font:inherit;padding:9px;max-width:100%;border:1px solid #c1d2c8;border-radius:8px;margin:5px 0}
    </style><a href="gaps.html">Local gap review</a> · <a href="graph.html">Graph</a>
    <h1>External prior work</h1>""",
        f"""<p>{len(rows)} passages · {len(set(r['url'] for r in rows))} external comparisons · {escape(batch['as_of'])}</p>
    <p>One selected external comparison per passage. The screen uses abstracts and selected PDF checks.
    Partial overlap means the outside study covers part of the question. Related work leaves a more distant comparison.
    Neither status confirms novelty. Check versions and experimental conditions before proposing a study.</p>
    <input aria-label="Search" type="search" placeholder="Paper, ID or topic">
    <select aria-label="Screening decision"><option value="">All passages</option>{options}</select>
    <label><input type="checkbox"> Local overlap flags only</label> <output></output>""",
    ]
    for r in rows:
        label = LABELS[r["state"]]
        flag = bool(r["local_overlap"])
        pdf = f' · <a href="{escape(r["pdf"])}">PDF checked</a>' if r.get("pdf") else ""
        html.append(
            f"""<details data-state="{r['state']}" data-flag="{int(flag)}"><summary>#{r['id']} · {escape(r['paper'])}
        <small>{label} · {r['publication']} {'· Local overlap flag' if flag else ''}</small></summary>
        <p><a href="{escape(r['local_pdf'])}#page={r['page']}">Source page {r['page']}</a> · {escape(r['field'])} · {escape(r['selection'])}</p>
        <blockquote>{escape(r['passage'])}</blockquote>
        <p><a href="{escape(r['url'])}">{escape(r['title'])}</a>{pdf}</p>
        <p>{escape(r['rationale'])}</p><small>Search terms · {escape(r['query'])}</small></details>"""
        )
    html.append(
        """<script>
    const q=document.querySelector('[type=search]'),s=document.querySelector('select'),c=document.querySelector('[type=checkbox]');
    function filter(){let n=0;for(const e of document.querySelectorAll('details')){
    e.hidden=!!((s.value&&e.dataset.state!==s.value)||(c.checked&&e.dataset.flag!=='1')||!e.textContent.toLowerCase().includes(q.value.toLowerCase()));
    if(!e.hidden)n++}document.querySelector('output').textContent=n+' passages'}
    q.oninput=s.onchange=c.onchange=filter;filter()</script></html>"""
    )
    (folder / "novelty.html").write_text("".join(html), encoding="utf8")
    (folder / "novelty.json").write_text(
        json.dumps(
            dict(run=evidence["run"], as_of=batch["as_of"], counts=counts, rows=rows),
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf8",
    )
    print(counts)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=Path("research-inventory/phase3"))
    build(parser.parse_args().out)
