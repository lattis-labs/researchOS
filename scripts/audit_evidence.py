"""Check local paper evidence against SQL and, optionally, fresh PDF parsing."""

import argparse
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
import hashlib
import json
from pathlib import Path
import sqlite3
import zlib

if __package__:
    from . import paper_text as pt
else:
    import paper_text as pt


def check(ok, paper, message):
    if not ok:
        raise ValueError(f"{paper}: {message}")


def audit(out, reparse=False):
    report = json.loads((out / "evidence.json").read_text())
    skipped = json.loads((out / "exclusions.json").read_text())
    ids = {p["id"] for p in report["papers"]}
    omitted = {p["id"] for p in skipped}
    check(
        len(ids) == len(report["papers"]) == report["accepted"]
        and len(omitted) == len(skipped) == report["skipped"]
        and len(ids | omitted) == report["attempted"],
        "inventory",
        "inconsistent coverage",
    )
    uri = (out / "text.db").resolve().as_uri() + "?mode=ro"

    def verify(item):
        pid = item["id"]
        path = pt.pdf_file(out, item["pdf"])
        with path.open("rb") as f:
            digest = hashlib.file_digest(f, "sha256").hexdigest()
        check(digest == item["sha256"], pid, "PDF changed")
        with closing(sqlite3.connect(uri, uri=True)) as db:
            row = db.execute(
                """SELECT a.document_key,d.content,a.url,p.pdf_url,p.title,p.areas
                FROM active_papers a JOIN paper_profiles p USING(paper_id)
                JOIN documents d ON a.document_key=d.key WHERE a.paper_id=? AND a.run_id=?""",
                (pid, report["run"]),
            ).fetchone()
            check(
                row
                and row[0] == pt.VERSION + ":" + digest
                and row[2:5] == (item["url"], item["pdf"], item["title"])
                and json.loads(row[5]) == item["areas"],
                pid,
                "source mismatch",
            )
            data = zlib.decompress(row[1])
            pages = json.loads(data)
            check(
                len(pages) == item["pages"]
                and len(data) == item["raw_bytes"]
                and len(row[1]) == item["compressed_bytes"],
                pid,
                "text size mismatch",
            )
            pt.validate(pages, item["title"])
            fields = db.execute(
                """SELECT field,selection,page,section,start,length,citations
                      FROM evidence_fields WHERE paper_id=?""",
                (pid,),
            ).fetchall()
        if reparse:
            check(pt.extract(path) == pages, pid, "extraction changed")
        check(
            {f[0] for f in fields}
            == set(pt.RULES)
            == set(item["evidence"]) | set(item["unresolved"])
            and not set(item["evidence"]) & set(item["unresolved"]),
            pid,
            "inconsistent fields",
        )
        for field, route, page, section, start, length, citations in fields:
            if page is None:
                check(
                    item["unresolved"].get(field) == route,
                    pid,
                    "unresolved field mismatch",
                )
                continue
            raw = pt.excerpt(pages, (0, field, page, section, start, length))
            expected = dict(
                page=page,
                section=section,
                start=start,
                length=length,
                text=raw,
                selection=route,
                references=pt.REFERENT.findall(raw),
            )
            check(
                item["evidence"].get(field) == expected
                and json.loads(citations) == expected["references"],
                pid,
                f"incorrect {field} passage",
            )
        return len(pages), len(item["evidence"])

    with closing(sqlite3.connect(uri, uri=True)) as db:
        check(
            ids == {r[0] for r in db.execute("SELECT paper_id FROM active_papers")},
            "inventory",
            "unexpected active papers",
        )
        check(
            not db.execute("PRAGMA foreign_key_check").fetchone(),
            "inventory",
            "broken SQL references",
        )
    with ThreadPoolExecutor(max_workers=2) as pool:
        verified = list(pool.map(verify, report["papers"]))
    pages = sum(n for n, _ in verified)
    passages = sum(n for _, n in verified)
    check(
        pages == report["pages"] and passages == report["passages"],
        "inventory",
        "incorrect totals",
    )
    return dict(
        run=report["run"],
        papers=len(ids),
        pages=pages,
        passages=passages,
        reparsed=reparse,
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--out", type=Path, default=Path("research-inventory/paper-text")
    )
    parser.add_argument("--reparse", action="store_true")
    args = parser.parse_args()
    print(json.dumps(audit(args.out, args.reparse)))
