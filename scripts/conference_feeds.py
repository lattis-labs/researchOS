"""Page through conference editions without topic queries or per-paper HTTP calls."""

import json
import os
import re

# Stable OpenAlex source IDs. These feeds supply candidates, never track verification.
INDEXES = {
    "neurips": "S4363606243",
    "aaai": "S4210191458",
    "sigir": "S4363608773",
    "ijcai": "S4306419999",
}
CONFERENCES = ("acl", "emnlp", "pmlr", "openreview", *INDEXES)
FIELDS = "id,doi,title,publication_date,primary_location,is_retracted,authorships,abstract_inverted_index"


def _paged(read, name, url, params, review=False, replay=False):
    """Stop only on a reconciled total. Refuse repeated pages and count drift."""

    seen = set()
    total = None
    size = 100
    while True:
        page = len(seen) // size + 1
        if review:
            params.update(limit=size, offset=len(seen))
        else:
            params.update(per_page=size)
            if not replay and os.getenv("OPENALEX_API_KEY"):
                params["api_key"] = os.environ["OPENALEX_API_KEY"]
                params.setdefault("cursor", "*")
            else:
                params["page"] = page
        payload = json.loads(read(f"{name}-{page}.json", url, params))
        rows = payload["notes" if review else "results"]
        count = payload["count"] if review else payload["meta"]["count"]
        if total is None:
            total = count
        if count != total or not isinstance(total, int) or total < 0:
            raise ValueError("Inconsistent conference total")
        for row in rows:
            if row["id"] in seen:
                raise ValueError("Repeated publication in conference pages")
            seen.add(row["id"])
        if len(seen) > total:
            raise ValueError("Unexpected record count")
        yield payload
        if len(seen) == total:
            return
        if len(rows) != size:
            raise ValueError("Incomplete conference page")
        if "cursor" in params:
            cursor = payload["meta"].get("next_cursor")
            if not cursor or cursor == params["cursor"]:
                raise ValueError("Missing or repeated cursor")
            params["cursor"] = cursor


def pages(source, start, end, read, pmlr, replay=False):
    years = range(start.year, end.year + 1)
    if source in INDEXES:
        filters = (
            f"primary_location.source.id:{INDEXES[source]},"
            f"from_publication_date:{start},to_publication_date:{end},is_retracted:false"
        )
        yield from _paged(
            read,
            f"{source}-{start}-{end}",
            "https://api.openalex.org/works",
            {"filter": filters, "select": FIELDS, "sort": "publication_date:asc"},
            replay=replay,
        )
    elif source == "pmlr":
        index = read("pmlr.html", pmlr).decode()
        volumes = re.findall(
            r'href="(v\d+)/?"><b>Volume \d+</b></a> Proceedings of ICML (\d{4})', index
        )
        selected = [(v, y) for v, y in volumes if int(y) in years]
        if not selected:
            raise ValueError("No matching ICML volume")
        for volume, year in dict.fromkeys(selected):
            base = pmlr + volume + "/"
            html = read(volume + ".html", base)
            bibliography = b""
            if b"assets/bib/bibliography.bib" in html:
                try:
                    bibliography = read(
                        volume + ".bib", base + "assets/bib/bibliography.bib"
                    )
                except OSError:
                    # The proceedings index remains usable without enrichment.
                    pass
            yield volume, year, html, bibliography
    else:
        for year in years:
            if source == "openreview":
                venue = f"ICLR.cc/{year}/Conference"
                for payload in _paged(
                    read,
                    f"iclr-{year}",
                    "https://api2.openreview.net/notes",
                    {"content.venueid": venue, "sort": "pdate:desc"},
                    True,
                ):
                    if any(
                        n["content"]["venueid"]["value"] != venue
                        for n in payload["notes"]
                    ):
                        raise ValueError("Unexpected ICLR edition")
                    yield payload
            else:
                filename = f"{year}.{source}.xml"
                yield read(
                    filename,
                    "https://raw.githubusercontent.com/acl-org/acl-anthology/master/data/xml/"
                    + filename,
                )
