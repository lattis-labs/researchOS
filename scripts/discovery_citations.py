"""Batch exact DOI matches. Unmatched identifiers keep their unknown status."""
import json
import argparse
import sqlite3
import subprocess
from datetime import date
from urllib.parse import urlencode
from pathlib import Path

DATA = Path(__file__).resolve().parents[1]/"research-inventory/discovery"


def collect(db):
    identifiers = [x[0] for x in db.execute("SELECT json_extract(summary,'$.doi') FROM papers WHERE json_extract(summary,'$.doi')<>'' ORDER BY id")]
    DATA.joinpath("citations").mkdir(exist_ok=True)
    for i in range(0, len(identifiers), 80):
        batch = identifiers[i:i+80]
        query = urlencode({"filter":"doi:"+"|".join(batch),"per_page":100,"select":"id,doi,cited_by_count"})
        raw = subprocess.check_output(["curl","-q","-fsS","--max-time","25","https://api.openalex.org/works?"+query])
        matches = {}
        for row in json.loads(raw)["results"]:
            key = (row["doi"] or "").lower().removeprefix("https://doi.org/")
            if key in batch and isinstance(row["cited_by_count"],int):
                matches[key] = dict(citations=row["cited_by_count"],asOf=date.today().isoformat(),source=row["id"])
        path=DATA/"citations"/f"{i}.json"
        path.with_suffix(".tmp").write_text(json.dumps(matches))
        path.with_suffix(".tmp").replace(path)
        print(i,len(matches),flush=True)


def icml(db):
    known = {key for key, in db.execute("SELECT url FROM papers WHERE url LIKE 'https://proceedings.mlr.press/%'")}
    folder = DATA/"citations"
    folder.mkdir(exist_ok=True)
    for i in range(100):
        query = urlencode({"filter":"primary_location.source.id:S4306419644,publication_year:2025|2026,is_retracted:false",
                           "per_page":100,"page":i+1,"select":"id,primary_location,cited_by_count"})
        raw = subprocess.check_output(["curl","-q","-fsS","--max-time","25","https://api.openalex.org/works?"+query])
        page = json.loads(raw)
        matches = {}
        for row in page["results"]:
            url = row["primary_location"]["landing_page_url"]
            if url in known and isinstance(row["cited_by_count"], int):
                matches[url] = dict(citations=row["cited_by_count"],asOf=date.today().isoformat(),source=row["id"])
        path = folder/f"icml-{i}.json"
        path.with_suffix(".tmp").write_text(json.dumps(matches))
        path.with_suffix(".tmp").replace(path)
        print(i,len(matches),flush=True)
        if not page["results"]:
            break


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--icml",action="store_true")
    args = parser.parse_args()
    with sqlite3.connect((DATA/"index.db").as_uri()+"?mode=ro",uri=True) as db:
        (icml if args.icml else collect)(db)
