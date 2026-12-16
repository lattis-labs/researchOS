"""Generate the frontend catalog overlay from the lab and ACL registries."""
import json
import re
from pathlib import Path

from published_library import select_astar, select_library
from scan_acl import catalog, normalized

ROOT = Path(__file__).resolve().parents[1]
LABS = json.loads((ROOT / "registry/labs.json").read_text(encoding="utf-8"))
PAPERS = json.loads((ROOT / "registry/lab-papers.json").read_text(encoding="utf-8"))["papers"]
ids = {lab["id"] for lab in LABS}
assert len(ids) == len(LABS), "Duplicate lab IDs"
assert len({paper["id"] for paper in PAPERS}) == len(PAPERS), "Duplicate paper IDs"
for paper in PAPERS:
    assert set(paper["sourceIds"]) <= ids, f"Unknown source in {paper['id']}"
    assert paper["url"].startswith("https://"), f"Invalid paper URL in {paper['id']}"
    assert paper["evidenceUrl"].startswith("https://"), f"Invalid evidence URL in {paper['id']}"
rows = catalog()
acl = json.loads((ROOT / "registry/acl-papers.json").read_text(encoding="utf-8"))["papers"]
data = (ROOT / "apps/researchos-web/data.js").read_text(encoding="utf-8")
topics = set(re.findall(r'id:"([^"]+)"', data.split(" topics:[", 1)[1].split("\n ]", 1)[0]))
for key in ("url", "id"):
    if len({p[key].rstrip("/") for p in rows}) != len(rows):
        raise ValueError(f"Duplicate catalog {key}")
for paper in acl:
    key = paper["id"]
    if (not re.fullmatch(r"\d{4}\.acl-long\.[1-9]\d*", key)
            or paper["url"] != f"https://aclanthology.org/{key}/"
            or paper["doi"] != f"10.18653/v1/{key}"
            or paper["sourceIds"] != ["acl"] or paper["kind"] != "Proceedings"
            or paper["dateKind"] != "proceedings-month"
            or not paper["topics"] or not set(paper["topics"]) <= topics
            or any(not paper[field].strip() for field in
                   ("title", "authors", "date", "venue", "question", "method", "summary"))
            or sum(normalized(p["title"]) == normalized(paper["title"]) for p in rows) != 1):
        raise ValueError(f"Check ACL record {key}")
snapshot = json.loads((ROOT / "registry/openalex.json").read_text(encoding="utf8"))
indexed = snapshot["papers"]
for paper in indexed:
    if (not set(paper["topics"]) <= topics or not paper["sourceIds"]
            or not set(paper["sourceIds"]) <= ids | {"openalex"}
            or not paper["url"].startswith("https://")
            or paper["evidenceUrl"] != "https://openalex.org/" + paper["id"][3:]):
        raise ValueError(f"Invalid OpenAlex metadata for {paper['id']}")
publication_data = json.loads((ROOT / "registry/publications.json").read_text(encoding="utf8"))
selected = select_astar(indexed, publication_data["works"])
published = select_astar(indexed, publication_data["works"], all_published=True)
astar_ids = {p["id"] for p in published}
# Preserve original published records outside the default conference selection.
original_only = [p for p in select_library(indexed, publication_data["works"], all_published=True)
                 if p["id"] not in astar_ids]
recent = [p for p in published if p["date"][:4] in ("2025", "2026")]
# Keep the ranked sample for the map. Include every published topic in search and Areas.
covered = {p["id"]: p["topics"] for p in selected + recent}
archive = [p for p in published if covered.get(p["id"]) != p["topics"]]
if not selected:
    raise ValueError("No eligible publications. Check publication evidence before regenerating.")
LABS.append(dict(id="openalex", group="Indexes", name="OpenAlex",
                 url="https://openalex.org/", desc="Topic search results without a matched institution in this catalog."))
output = (
    "/* Generated from registry by scripts/sync_lab_catalog.py. */\n"
    f"window.RS.citationDate = {json.dumps(snapshot['asOf'])};\n"
    "window.RS.sources = window.RS.sources.filter(s => !['Academic labs','Industry labs','Preprints'].includes(s.group)).concat("
    + json.dumps(LABS, ensure_ascii=False)
    + ");\n"
    "window.RS.papers = " + json.dumps(selected, ensure_ascii=False) + ";\n"
    "window.RS.recent = " + json.dumps(recent, ensure_ascii=False) + ";\n"
    "window.RS.archive = " + json.dumps(archive, ensure_ascii=False) + ";\n"
    "window.RS.originalOnly = " + json.dumps(original_only, ensure_ascii=False) + ";\n"
    "window.RS.ideas = [];\n"
)
(ROOT / "apps/researchos-web/lab-data.js").write_text(output, encoding="utf-8")
print(f"Generated catalog: {len(published)} published papers, {len(selected)} in the author-ranked map")
