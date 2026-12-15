"""Generate the frontend lab overlay from the canonical lab registry."""
import json
from pathlib import Path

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
output = (
    "/* Generated from registry/labs.json and registry/lab-papers.json. */\n"
    "window.RS.sources = window.RS.sources.filter(s => !['Academic labs','Industry labs'].includes(s.group)).concat("
    + json.dumps(LABS, ensure_ascii=False)
    + ");\n"
    "window.RS.papers = window.RS.papers.map(p=>({...p,kind:'Proceedings',sourceIds:['acl']})).concat("
    + json.dumps(PAPERS, ensure_ascii=False)
    + ");\n"
)
(ROOT / "apps/researchos-web/lab-data.js").write_text(output, encoding="utf-8")
print(f"Generated catalog: {len(LABS)} lab sources, {len(PAPERS)} lab-paper records")
