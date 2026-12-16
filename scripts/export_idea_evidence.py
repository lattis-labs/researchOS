"""Export only method and research-question excerpts for the local idea builder."""

import argparse
import hashlib
import json
from pathlib import Path
import re

if __package__:
    from . import audit_evidence
else:
    import audit_evidence

WEB = Path(__file__).resolve().parents[1] / "apps/researchos-web"


def clean(text):
    return " ".join(re.sub(r"(?<=\w)-\n(?=[a-z])", "", text).split())


def source(p, prior, closed=()):
    evidence = p["evidence"]
    method = evidence.get("method")
    if not method or not p["areas"]:
        return
    if not re.fullmatch(
        r"https://(?:aclanthology\.org/\d{4}\.(?:acl-(?:long|short)|emnlp-main)\.\d+/|proceedings\.mlr\.press/v306/[a-z0-9-]+\.html)",
        p["url"],
    ):
        raise ValueError("Unsupported publication")
    if not re.fullmatch(
        r"https://(?:aclanthology\.org/[\w.-]+\.pdf|raw\.githubusercontent\.com/mlresearch/v306/main/assets/[\w-]+/[\w-]+\.pdf)",
        p["pdf"],
    ):
        raise ValueError("Unsupported PDF")
    for field in ("limitations", "future work", "problem"):
        ref = evidence.get(field)
        if not ref or (p["id"], field) in closed:
            continue
        note = prior.get(
            (p["sha256"], hashlib.sha256(ref["text"].encode()).hexdigest())
        )
        if note and note["status"] == "scope":
            continue
        text = clean(ref["text"])
        if re.search(
            r"several limitations|following limitations|we (?:hope|release)|promising avenues|acknowledge (?:certain|some|a few) limitations",
            text,
            re.I,
        ):
            continue
        if field == "limitations" and not re.search(
            r"limit|only|cannot|did not|requires?|reli(?:es|ance)|restricted|constraint|do not|does not|focus",
            text,
            re.I,
        ):
            continue
        return dict(
            id="study-" + hashlib.sha256(p["url"].encode()).hexdigest()[:20],
            title=p["title"],
            url=p["url"],
            pdf=p["pdf"],
            venue=p["venue"],
            topics=p["areas"],
            idea=clean(method["text"]),
            page=method["page"],
            field=field,
            gap=text,
            gapPage=ref["page"],
            tied="tied" in (ref["selection"], method["selection"]),
            prior=(
                dict(title=note["title"], url=note["url"], note=note["rationale"])
                if note
                else None
            ),
        )


def export(folder):
    audit_evidence.audit(folder)
    papers = json.loads((folder / "evidence.json").read_text())["papers"]
    reviews = Path(__file__).resolve().parents[1] / "registry/novelty-review.json"
    prior = (
        {
            (n["source_hash"], n["passage_hash"]): n
            for n in json.loads(reviews.read_text())["entries"]
        }
        if reviews.exists()
        else {}
    )
    gaps = folder / "gaps.json"
    closed = set()
    if gaps.is_file():
        gap_data = json.loads(gaps.read_text())
        if (
            gap_data["summary"]["run"]
            != json.loads((folder / "evidence.json").read_text())["run"]
        ):
            raise ValueError("Gap review refers to a different run")
        closed = {
            (q["source"], q["field"])
            for q in gap_data["questions"]
            if q["status"] == "resolved"
        }
    rows = [item for p in papers if (item := source(p, prior, closed))]
    payload = json.dumps(rows, ensure_ascii=False, separators=(",", ":")).replace(
        "<", "\\u003c"
    )
    (WEB / "idea-evidence.js").write_text(
        "window.RS.ideaEvidence=" + payload + ";\n", encoding="utf8"
    )
    print(len(rows), "full-text sources with a method and matching context")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=Path("research-inventory/phase3"))
    export(parser.parse_args().out)
