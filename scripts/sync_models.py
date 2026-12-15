"""Build the grouped model catalog from public provider and repository metadata."""
import argparse
import json
import re
from datetime import date, datetime, timezone
from pathlib import Path
from urllib.request import urlopen, Request

ROOT = Path(__file__).resolve().parents[1]
HF = "https://huggingface.co/"
FIELDS = "&limit=1000&expand=safetensors&expand=pipeline_tag&expand=tags&expand=config&expand=downloads&expand=createdAt"
URLS = {
    "qmodels.json": HF + "api/models?author=Qwen" + FIELDS,
    "omodels.json": HF + "api/models?author=openai" + FIELDS,
    "oall.md": "https://developers.openai.com/api/docs/models/all.md",
    "gmodels.html": "https://ai.google.dev/gemini-api/docs/models",
    "ali-models.html": "https://www.alibabacloud.com/help/en/model-studio/models",
    "requesty.json": "https://router.requesty.ai/v1/models",
}


def fetch(url):
    pages = []
    while url:
        with urlopen(Request(url, headers={"Accept": "text/markdown" if "google.dev" in url else "*/*"}), timeout=45) as response:
            data = response.read().decode()
            if not url.startswith(HF):
                return data
            pages.extend(json.loads(data))
            link = re.search(r'<(https://huggingface.co/api/models\?[^>]+)>; rel="next"', response.headers.get("Link", ""))
            url = link[1] if link else None
    return json.dumps(pages)


def build(raw):
    groups = {}

    def row(lab, name):
        return groups.setdefault(lab, {}).setdefault(name.lower(), {"id": name})

    for lab, key in [("alibaba", "qmodels.json"), ("openai", "omodels.json")]:
        for m in json.loads(raw[key]):
            name = m["id"].split("/", 1)[1]
            item = row(lab, name)
            item.update(repo=m["id"], repositoryDate=(m.get("createdAt") or "")[:10],
                        papers=sorted({x[6:] for x in m["tags"]
                                       if re.fullmatch(r"arxiv:\d{4}\.\d{4,5}(?:v\d+)?", x)}),
                        task=m.get("pipeline_tag"), arch=m.get("config", {}).get("model_type"),
                        total=m.get("safetensors", {}).get("total"), downloads=m.get("downloads"),
                        license=next((x[8:] for x in m["tags"] if x.startswith("license:")), None))
    for name in re.findall(r'>(qwen[\w.-]+)<', raw["ali-models.html"], re.I):
        row("alibaba", name)["docs"] = URLS["ali-models.html"]
    for name, status in re.findall(r'\]\(/api/docs/models/([\w.-]+)\.md\): ([^\n]+)', raw["oall.md"]):
        item = row("openai", name)
        item["docs"] = "https://developers.openai.com/api/docs/models/" + name
        if status.startswith(("Deprecated", "Shut down")):
            item["status"] = status.split(".")[0]
    for name in re.findall(r'/docs/models/(gemini-[\w.-]+)\)', raw["gmodels.html"]):
        row("google", name)["docs"] = "https://aistudio.google.com/docs/models/" + name
    for name in ["gemini-2.5-pro", "gemini-2.5-flash"]:
        if "`" + name + "` is" in raw["gmodels.html"]:
            row("google", name).update(docs="https://aistudio.google.com/docs/models", status="Deprecated")
    if any(sum("docs" in x for x in groups.get(k, {}).values()) < 5 for k in ("google","alibaba","openai")):
        raise ValueError("Provider catalog format changed")
    for m in json.loads(raw["requesty.json"])["data"]:
        item = row(m["model_lab"], m["model_canonical_name"])
        repo = m.get("hugging_face_id", "")
        if repo and re.fullmatch(r'[\w.-]+/[\w.-]+', repo):
            item.setdefault("repo", repo)
        endpoint = {k: m.get(k) for k in ("id", "context_window", "max_output_tokens",
                                          "input_price", "output_price", "cached_price")}
        if m.get("created"):
            endpoint["listed"] = datetime.fromtimestamp(m["created"], timezone.utc).date().isoformat()
        endpoint["features"] = [k[9:].replace("_", " ") for k in ("supports_vision","supports_reasoning",
                                 "supports_tool_calling","supports_web_search","supports_caching") if m.get(k)]
        item.setdefault("routes", []).append(endpoint)
    for lab, models in groups.items():
        for key, item in models.items():
            # A model name encodes rounded sizes, not an exact count.
            if not key.startswith("sae-"):
                size = re.search(r'(?:^|-)(\d+(?:\.\d+)?)([bt])(?:-|$)', key)
                active = re.search(r'-a(\d+(?:\.\d+)?)b(?:-|$)', key)
                if size:
                    label = round(float(size[1]) * (1e12 if size[2] == "t" else 1e9))
                    if abs((item.get("total") or 0) - label) > label * 0.1:
                        item["nominal"] = label
                if active:
                    item["activeLabel"] = round(float(active[1]) * 1e9)
            if lab == "openai" and key in ("gpt-oss-120b", "gpt-oss-20b"):
                item["active"] = 5100000000 if key.endswith("120b") else 3600000000
                item["spec"] = "https://deploymentsafety.openai.com/gpt-oss/architecture"
            if item.get("routes"):
                item["routes"].sort(key=lambda r: (r["input_price"] is None, r["input_price"], r["id"]))
    return {lab: list(models.values()) for lab, models in groups.items()}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--from-dir", type=Path, help="Read previously downloaded source files")
    args = parser.parse_args()
    raw = {k: (args.from_dir / k).read_text() if args.from_dir else fetch(url) for k, url in URLS.items()}
    groups = build(raw)
    output = ROOT / "apps/researchos-web/model-data.js"
    output.write_text("// Generated by scripts/sync_models.py\nwindow.RS.catalog = " +
                      json.dumps({"date": date.today().isoformat(), "groups": groups}, ensure_ascii=False) + ";\n")
    print({k: len(v) for k, v in groups.items()})
