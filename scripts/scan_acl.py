"""Collect ACL long-paper metadata for review, without publishing candidates."""
import argparse
import calendar
import json
import re
import sys
import xml.etree.ElementTree as ET
from collections import Counter
from http.client import HTTPException
from datetime import date, datetime, timezone
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
SOURCE = "https://raw.githubusercontent.com/acl-org/acl-anthology/master/data/xml/{}.acl.xml"
TOPICS = {
    "agents": r"agents?|agentic|tool use",
    "reasoning": r"reasoning|chain.of.thought",
    "continual-learning": r"continual learning|catastrophic forgetting",
    "post-training": r"post.training|reinforcement learning|preference optimization",
    "distillation": r"distill\w*",
    "efficiency": r"quantization|speculative decoding|efficient inference",
    "evaluation": r"hallucinations?|benchmarks?|evaluat\w*",
    "personalization": r"personali[sz]\w*",
    "retrieval": r"retrieval|rag",
    "architecture": r"mixture.of.experts|transformers?",
}


def normalized(value):
    return re.sub(r"[\W_]+", "", value.casefold())


def catalog():
    raw = (ROOT / "apps/researchos-web/data.js").read_text(encoding="utf8")
    seed = raw.split(" papers:[", 1)[1].split("\n ]", 1)[0]
    rows = [dict(re.findall(r'(id|title|authors|url):"([^"]+)"', line))
            for line in seed.splitlines() if 'url:"https://aclanthology.org/' in line]
    if not rows or len(rows) != seed.count('url:'):
        raise ValueError("Unexpected seed catalog format")
    for name in ("lab", "acl"):
        rows.extend(json.loads((ROOT / f"registry/{name}-papers.json").read_text(encoding="utf8"))["papers"])
    rows.extend(json.loads((ROOT / "registry/openalex.json").read_text(encoding="utf8"))["papers"])
    return rows


def text(node):
    return " ".join("".join(node.itertext()).split()) if node is not None else ""


def scan(xml, today, existing):
    root = ET.fromstring(xml)
    collection = root.get("id", "")
    volume = root.find("volume[@id='long']")
    if (not re.fullmatch(r"\d{4}\.acl", collection) or volume is None
            or volume.get("type") != "proceedings" or volume.findtext("meta/venue") != "acl"
            or volume.findtext("meta/year") != collection[:4] or not volume.findall("paper")):
        raise ValueError("Expected ACL long proceedings with matching year")
    month = volume.findtext("meta/month")
    published = date(int(collection[:4]), list(calendar.month_name).index(month), 1)
    # Six calendar months including the scan month. No day precision in ACL metadata.
    age = (today.year - published.year) * 12 + today.month - published.month
    urls = {p["url"].rstrip("/") for p in existing}
    titles = {normalized(p["title"]) for p in existing}
    counts = Counter()
    candidates = []
    conflicts = []
    papers = volume.findall("paper")
    for paper in papers:
        number = paper.get("id", "")
        key = f"{collection}-long.{number}"
        url = f"https://aclanthology.org/{key}"
        title = text(paper.find("title"))
        authors = [" ".join(filter(None, (text(a.find("first")), text(a.find("last")))))
                   for a in paper.findall("author")]
        doi = paper.findtext("doi")
        if not 0 <= age < 6:
            counts["outsideWindow"] += 1
        elif (not re.fullmatch("[1-9][0-9]*", number) or not title or not all(authors)
              or not authors or doi != f"10.18653/v1/{key}"):
            counts["invalidMetadata"] += 1
        elif url in urls:
            counts["known"] += 1
        elif normalized(title) in titles:
            conflicts.append({"url": url + "/", "title": title, "authors": authors})
            counts["possibleDuplicate"] += 1
        elif not re.search(r"\b(llms?|large language models?)\b",
                           title + " " + text(paper.find("abstract")), re.I):
            counts["outsideScope"] += 1
        else:
            tags = [tag for tag, pattern in TOPICS.items()
                    if re.search(rf"\b({pattern})\b", title, re.I)]
            candidates.append(dict(id=key, title=title, authors=", ".join(authors),
                                   venue=f"ACL {published.year} · Long papers",
                                   date=f"{month} {published.year}", dateKind="proceedings-month",
                                   url=url + "/", doi=doi, topics=tags,
                                   kind="Proceedings", sourceIds=["acl"]))
            counts["candidates"] += 1
            urls.add(url)
            titles.add(normalized(title))
    return dict(collection=collection, asOf=today.isoformat(), fetched=len(papers),
                counts=dict(counts), conflicts=conflicts, candidates=candidates)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--xml", type=Path, help="Read a local ACL XML collection")
    parser.add_argument("--as-of", type=date.fromisoformat, default=datetime.now(timezone.utc).date())
    parser.add_argument("--output", type=Path, default=Path("acl-review.json"))
    args = parser.parse_args()
    # ACL annual meeting is held mid-year. Early-year scans check the prior edition.
    year = args.as_of.year - (args.as_of.month < 6)
    source = str(args.xml) if args.xml else SOURCE.format(year)
    try:
        if args.xml:
            xml = args.xml.read_bytes()
        else:
            with urlopen(source, timeout=60) as response:
                xml = response.read()
        result = scan(xml, args.as_of, catalog())
        if not args.xml and result["collection"] != f"{year}.acl":
            raise ValueError("Wrong collection returned")
        report = dict(source=source, status="completed", **result)
    except (OSError, HTTPException, ValueError, ET.ParseError) as exc:
        report = dict(source=source, status="failed", asOf=args.as_of.isoformat(), error=str(exc))
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf8")
    print(report["status"], source, report.get("counts", report.get("error")))
    return int(report["status"] == "failed")


if __name__ == "__main__":
    sys.exit(main())
