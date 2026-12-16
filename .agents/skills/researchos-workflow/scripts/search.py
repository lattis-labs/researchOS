"""Find ResearchOS records in the local published library without refreshing it."""
import argparse
import json
from pathlib import Path
import re
import sys

ROOT = Path.cwd()
if not (ROOT / "scripts/published_library.py").is_file():
    sys.exit("Run this command from the ResearchOS repository root.")
sys.path.insert(0, str(ROOT / "scripts"))
from published_library import select_library


def normalize(text):
    return " ".join(re.findall(r"\w+", text.casefold()))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("query", nargs="*", help="All words must match title, ID, authors, topics or preview")
    parser.add_argument("--topic", help="Exact topic ID")
    parser.add_argument("--limit", type=int, default=10)
    args = parser.parse_args()
    terms = set(normalize(" ".join(args.query)).split())
    if not (terms or args.topic) or args.limit < 1:
        parser.error("Supply search terms or --topic and a positive limit.")
    registry = ROOT / "registry"
    snapshot = json.loads((registry / "openalex.json").read_text(encoding="utf8"))
    evidence = json.loads((registry / "publications.json").read_text(encoding="utf8"))
    previews = ROOT / "apps/researchos-web/paper-details.js"
    details = {}
    if previews.exists():
        data = previews.read_text(encoding="utf8").split("window.RS.paperDetails = ", 1)[1]
        details = json.loads(data.strip().removesuffix(";"))
    matches = []
    for paper in select_library(snapshot["papers"], evidence["works"], all_published=True):
        if args.topic and args.topic not in paper["topics"]:
            continue
        excerpt = details.get(paper["id"], {}).get("excerpt", "")
        fields = [paper["title"], paper["authors"], paper["id"], *paper["topics"], excerpt]
        if terms <= set(normalize(" ".join(fields)).split()):
            row = {k: paper[k] for k in ("id", "title", "date", "venue", "topics", "url", "evidenceUrl")}
            matches.append(dict(row, excerpt=excerpt))
    matches.sort(key=lambda p: (len(terms.intersection(normalize(p["title"]).split())), p["date"]), reverse=True)
    print(json.dumps({"asOf": snapshot["asOf"], "matches": len(matches),
                      "results": matches[:args.limit]}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
