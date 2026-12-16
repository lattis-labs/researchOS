"""Bounded public research feeds. Keep raw responses replayable without credentials."""

from datetime import datetime, timezone
from html import unescape
import xml.etree.ElementTree as ET
import json
import os
from pathlib import Path
import re
from urllib.parse import urlencode
from urllib.request import Request, urlopen

if __package__:
    from .scan_acl import text
    from . import conference_feeds as bulk
else:
    from scan_acl import text
    import conference_feeds as bulk

DAILY = ("openalex", "semantic", "arxiv")
WEEKLY = bulk.CONFERENCES
PMLR = "https://proceedings.mlr.press/"


def fetch(source, start, end, limit, cache=None, replay=False):
    def read(filename, url, params=None, headers=None):
        path = Path(cache) / filename if cache else None
        if replay:
            return path.read_bytes()
        if params:
            url += "?" + urlencode(params)
        request = Request(
            url, headers={"User-Agent": "ResearchOS/1.0", **(headers or {})}
        )
        with urlopen(request, timeout=35) as response:
            data = response.read(64 * 1024 * 1024 + 1)
        if len(data) > 64 * 1024 * 1024:
            raise ValueError("Response over 64 MiB")
        if path:
            path.parent.mkdir(exist_ok=True, parents=True)
            path.write_bytes(data)
        return data

    if source == "openalex":
        params = {
            "filter": f"from_publication_date:{start},to_publication_date:{end}",
            "search": '"large language model" OR "LLM"',
            "sort": "publication_date:desc",
            "per_page": limit,
            "select": "id,doi,title,publication_date,primary_location,is_retracted,authorships,abstract_inverted_index",
        }
        if os.getenv("OPENALEX_API_KEY"):
            params["api_key"] = os.environ["OPENALEX_API_KEY"]
        return read("openalex.json", "https://api.openalex.org/works", params)
    if source == "semantic":
        headers = (
            {"x-api-key": os.environ["S2_API_KEY"]} if os.getenv("S2_API_KEY") else {}
        )
        return read(
            "semantic.json",
            "https://api.semanticscholar.org/graph/v1/paper/search",
            {
                "query": "large language models",
                "publicationDateOrYear": f"{start}:{end}",
                "limit": limit,
                "fields": "title,authors,venue,publicationDate,abstract,externalIds",
            },
            headers,
        )
    if source == "arxiv":
        return read(
            "arxiv.xml",
            "https://export.arxiv.org/api/query",
            {
                "search_query": f'(ti:"large language model" OR ti:LLM) AND submittedDate:[{start:%Y%m%d}0000 TO {end:%Y%m%d}2359]',
                "sortBy": "submittedDate",
                "sortOrder": "descending",
                "max_results": limit,
            },
        )
    if source in WEEKLY:
        return bulk.pages(source, start, end, read, PMLR, replay=replay)
    raise ValueError("Unsupported feed")


def record(
    key,
    title,
    url,
    published,
    authors,
    venue="",
    abstract="",
    doi="",
    status="unverified",
    kind="indexed",
    edition=None,
):
    return dict(
        key=key,
        title=" ".join((title or "").split()),
        url=url,
        published=published,
        authors=[name.strip() for name in authors if name and name.strip()],
        venue=venue or "",
        abstract=" ".join((abstract or "").split()),
        doi=(doi or "").lower().removeprefix("https://doi.org/"),
        status=status,
        kind=kind,
        edition=edition,
    )


def openalex(data, conference=None):
    payload = data if isinstance(data, dict) else json.loads(data)
    for p in payload["results"]:
        if p.get("is_retracted") is not False or not re.fullmatch(
            r"https://openalex.org/W\d+", p["id"]
        ):
            continue
        location = p.get("primary_location") or {}
        source = location.get("source") or {}
        published = (
            source.get("type") in ("conference", "journal")
            and location.get("version") == "publishedVersion"
            and location.get("is_published") is True
        )
        if (
            conference
            and source.get("id", "").split("/")[-1] != bulk.INDEXES[conference]
        ):
            raise ValueError("Unexpected OpenAlex venue")
        positions = sorted(
            (i, word)
            for word, indices in (p.get("abstract_inverted_index") or {}).items()
            for i in indices
        )
        yield record(
            p["id"],
            p["title"],
            location.get("landing_page_url") or p["id"],
            p["publication_date"],
            [a["author"]["display_name"] for a in p["authorships"]],
            source.get("display_name"),
            " ".join(w for _, w in positions),
            p.get("doi"),
            "indexed-published" if published else "unverified",
            edition=(
                (
                    conference.upper(),
                    int(p["publication_date"][:4]),
                    source["id"],
                    None,
                    None,
                )
                if conference
                else None
            ),
        )


def semantic(data):
    for p in json.loads(data)["data"]:
        key = p["paperId"]
        yield record(
            key,
            p["title"],
            "https://www.semanticscholar.org/paper/" + key,
            p.get("publicationDate"),
            [a["name"] for a in p["authors"]],
            p.get("venue"),
            p.get("abstract"),
            (p.get("externalIds") or {}).get("DOI"),
        )


def arxiv(data):
    root = ET.fromstring(data)
    if root.tag != "{http://www.w3.org/2005/Atom}feed":
        raise ValueError("Unexpected arXiv response")
    for p in root.findall("{*}entry"):
        key = p.findtext("{*}id").split("/abs/")[-1]
        if not re.fullmatch(r"\d{4}\.\d{4,5}(v\d+)?", key):
            raise ValueError("Invalid arXiv entry")
        yield record(
            key,
            p.findtext("{*}title"),
            "https://arxiv.org/abs/" + re.sub(r"v\d+$", "", key),
            p.findtext("{*}published")[:10],
            [a.text for a in p.findall("{*}author/{*}name")],
            "arXiv",
            p.findtext("{*}summary"),
            status="preprint",
            kind="submitted",
        )


def openreview(data):
    payload = data if isinstance(data, dict) else json.loads(data)
    for p in payload["notes"]:
        content = p["content"]
        venue = content["venueid"]["value"]
        if not re.fullmatch(r"ICLR\.cc/\d{4}/Conference", venue) or not p.get("pdate"):
            continue
        published = (
            datetime.fromtimestamp(p["pdate"] / 1000, timezone.utc).date().isoformat()
        )
        yield record(
            p["id"],
            content["title"]["value"],
            "https://openreview.net/forum?id=" + p["id"],
            published,
            content["authors"]["value"],
            venue,
            content.get("abstract", {}).get("value"),
            status="venue-listed",
            kind="publication",
            edition=(
                "ICLR",
                int(venue.split("/")[1]),
                "https://openreview.net/group?id=" + venue,
                None,
                None,
            ),
        )


def anthology(data, venue, tracks):
    root = ET.fromstring(data)
    collection = root.get("id", "")
    if not re.fullmatch(r"\d{4}\." + venue, collection):
        raise ValueError("Invalid Anthology collection")
    year = collection[:4]
    for track in tracks:
        volume = root.find(f"volume[@id='{track}']")
        if volume is None and track == "short":
            continue
        if (
            volume is None
            or volume.get("type") != "proceedings"
            or volume.findtext("meta/year") != year
            or volume.findtext("meta/venue") != venue
            or not volume.findall("paper")
        ):
            raise ValueError("Invalid Anthology volume")
        published = datetime.strptime(
            volume.findtext("meta/month") + year, "%B%Y"
        ).strftime("%Y-%m")
        slug = f"{collection}-{track}"
        edition = (
            f"{venue.upper()} {track}",
            int(year),
            f"https://aclanthology.org/volumes/{slug}/",
            None,
            None,
        )
        for paper in volume.findall("paper"):
            number = paper.get("id", "")
            key = f"{slug}.{number}"
            doi = paper.findtext("doi")
            if not re.fullmatch(r"[1-9]\d*", number) or doi not in (
                "10.18653/v1/" + key,
                "10.18653/" + key,
            ):
                raise ValueError("Invalid Anthology identifier")
            yield record(
                key,
                text(paper.find("title")),
                f"https://aclanthology.org/{key}/",
                published,
                [
                    " ".join([text(a.find("first")), text(a.find("last"))])
                    for a in paper.findall("author")
                ],
                f"{venue.upper()} {year} · {track.title()} papers",
                text(paper.find("abstract")),
                doi,
                "proceedings",
                "proceedings-month",
                edition,
            )


def acl(data):
    return anthology(data, "acl", ("long", "short"))


def emnlp(data):
    return anthology(data, "emnlp", ("main",))


def pmlr(data):
    volume, year, raw, *extra = data
    abstracts = {}
    if extra:
        for entry in re.split(r"(?im)^@inproceedings\s*\{", extra[0].decode())[1:]:
            url = re.search(r"(?im)^\s*url\s*=\s*\{([^}]+)\}", entry)
            abstract = re.search(
                r"(?ims)^\s*abstract\s*=\s*\{(.*?)\},?\s*^\s*\}", entry
            )
            if url and abstract:
                abstracts[url[1]] = abstract[1]
    html = raw.decode()
    match = re.search(
        r"Published as Volume "
        + volume[1:]
        + r" by the Proceedings of Machine Learning Research on (\d+ \w+ \d{4})",
        html,
    )
    if not match or '<div class="paper">' not in html:
        raise ValueError("Missing PMLR proceedings metadata")
    published = datetime.strptime(match[1], "%d %B %Y").date().isoformat()
    event = re.search(r" on (\d+)-(\d+) (\w+ " + year + r") Published", html)
    dates = (
        [
            datetime.strptime(day + " " + event[3], "%d %B %Y").date().isoformat()
            for day in event.groups()[:2]
        ]
        if event
        else [None, None]
    )
    base = PMLR + volume + "/"
    for block in html.split('<div class="paper">')[1:]:
        title = re.search(r'<p class="title">(.*?)</p>', block, re.S)
        authors = re.search(r'<span class="authors">(.*?)</span>', block, re.S)
        link = re.search(
            r'href="(' + re.escape(base) + r'[\w-]+\.html)">abs</a>', block
        )
        if not (title and authors and link):
            raise ValueError("Malformed ICML paper")
        yield record(
            link[1],
            unescape(re.sub("<[^>]+>", "", title[1])),
            link[1],
            published,
            unescape(authors[1]).split(",\xa0"),
            "ICML " + year,
            abstract=abstracts.get(link[1], ""),
            status="proceedings",
            kind="publication",
            edition=("ICML", int(year), base, *dates),
        )


PARSERS = {
    f.__name__: f for f in (acl, emnlp, pmlr, openalex, arxiv, semantic, openreview)
}


def batches(source, raw):
    # Single responses are also supported for legacy recordings and tests.
    if source not in WEEKLY or isinstance(raw, (bytes, str, tuple)):
        yield PARSERS[source](raw)
        return
    for page in raw:
        yield (
            openalex(page, source) if source in bulk.INDEXES else PARSERS[source](page)
        )
