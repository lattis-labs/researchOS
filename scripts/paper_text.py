"""Private, source-linked paper evidence. No model or network needed for replay."""

import argparse
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
import json
from pathlib import Path
import re
import sqlite3
import subprocess
import tempfile
import shutil
import sys
import zlib
from collections import Counter
from contextlib import closing

if __package__:
    from .evidence_selector import Selector
else:
    from evidence_selector import Selector


def shortlist(db, run, limit):
    return [
        dict(row)
        for row in db.execute(
            """
    SELECT p.id,p.title,p.url,p.venue,r.matches,s.source,s.external_id,s.doi
    FROM discovery_papers p JOIN semantic_scores r ON p.id=r.paper_id
    JOIN source_provenance s ON p.id=s.paper_id AND p.url=s.url
    WHERE p.run_id=? AND p.status='proceedings' AND p.possible_duplicate=0
    AND r.decision='review' AND s.source IN ('acl','emnlp','pmlr')
    ORDER BY r.similarity DESC,p.id LIMIT ?""",
            (run, limit),
        )
    ]


def pdf_url(p):
    key = p["external_id"]
    match = re.fullmatch(r"(\d{4})\.(acl-(?:long|short)|emnlp-main)\.[1-9]\d*", key)
    if (
        match
        and match[2].split("-")[0] == p["source"]
        and p["url"] == f"https://aclanthology.org/{key}/"
        and p["doi"] in ("10.18653/" + key, "10.18653/v1/" + key)
    ):
        return p["url"].rstrip("/") + ".pdf"
    match = re.fullmatch(
        r"https://proceedings\.mlr\.press/(v267|v306)/([a-z0-9-]+)\.html", key
    )
    if match and p["source"] == "pmlr" and p["url"] == key:
        return f"https://raw.githubusercontent.com/mlresearch/{match[1]}/main/assets/{match[2]}/{match[2]}.pdf"
    raise ValueError("Unsupported proceedings provenance")


def pdf_file(folder, url):
    return folder / "pdfs" / (sha256(url.encode()).hexdigest() + ".pdf")


def check_pdf(f):
    if f.read(5) != b"%PDF-":
        raise ValueError("Invalid PDF")
    f.seek(max(0, f.seek(0, 2) - 2048))
    if b"%%EOF" not in f.read():
        raise ValueError("Incomplete PDF")
    f.seek(0)


def download(folder, p):
    try:
        url = pdf_url(p)
        path = pdf_file(folder, url)
        if path.exists():
            try:
                with path.open("rb") as f:
                    check_pdf(f)
                return
            except ValueError:
                pass
        path.parent.mkdir(parents=True, exist_ok=True)
        if shutil.disk_usage(path.parent).free < 1024**3:
            raise OSError("Less than 1 GiB free")
        with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as temp:
            tmp = Path(temp.name)
        try:
            subprocess.run(
                [
                    "curl",
                    "-q",
                    "-fsS",
                    "--connect-timeout",
                    "12",
                    "--retry",
                    "1",
                    "--retry-max-time",
                    "55",
                    "--max-time",
                    "80",
                    "--max-filesize",
                    "52428800",
                    url,
                    "-o",
                    str(tmp),
                ],
                check=True,
            )
            with tmp.open("rb") as f:
                check_pdf(f)
            tmp.replace(path)
        finally:
            tmp.unlink(missing_ok=True)
    except (OSError, ValueError, subprocess.CalledProcessError) as exc:
        print(f"Paper {p['id']} download failed ({exc})", flush=True)


def inputs():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, default=Path("research.db"))
    parser.add_argument("--run", type=int)
    size = parser.add_mutually_exclusive_group()
    size.add_argument("--limit", type=int, default=20)
    size.add_argument(
        "--all", action="store_true", help="Process the entire selected shortlist"
    )
    parser.add_argument(
        "--fetch-only",
        action="store_true",
        help="Populate PDF cache without updating reports",
    )
    parser.add_argument(
        "--out", type=Path, default=Path("research-inventory/paper-text")
    )
    parser.add_argument(
        "--fetch",
        action="store_true",
        help="Download missing PDFs from proceedings hosts",
    )
    parser.add_argument(
        "--model-budget",
        type=int,
        default=0,
        help="Maximum new offline model calls to resolve tied passages",
    )
    args = parser.parse_args()
    if args.model_budget < 0:
        parser.error("Use a nonnegative model budget")
    if args.limit < 1:
        parser.error("Use a positive limit")
    with closing(
        sqlite3.connect(args.db.resolve().as_uri() + "?mode=ro", uri=True)
    ) as source:
        source.row_factory = sqlite3.Row
        run = (
            args.run
            or source.execute(
                "SELECT MAX(run_id) FROM discovery_papers p JOIN semantic_scores s ON p.id=s.paper_id WHERE s.decision='review'"
            ).fetchone()[0]
        )
        papers = shortlist(source, run, -1 if args.all else args.limit)
    args.out.mkdir(parents=True, exist_ok=True)
    if args.fetch or args.fetch_only:
        with ThreadPoolExecutor(max_workers=6) as pool:
            for i, _ in enumerate(pool.map(lambda p: download(args.out, p), papers), 1):
                if i % 50 == 0 or i == len(papers):
                    print(f"Checked {i}/{len(papers)} downloads", flush=True)
    if args.fetch_only:
        sys.exit(0)
    return papers, args.out, run, args.model_budget


# Each pointer addresses a contiguous substring of the original page text.
RULES = {
    "problem": r"we aim to|remains? (?:difficult|unclear|challenging|unexplored|unknown)|key challenge|fundamental challenge|we (?:study|investigate|address)|struggle[sd]? to",
    "existing methods": r"(?:prior|existing|previous|current|traditional|recent|earlier) (?:work|studies|methods|approaches|systems|models|research)|(?:previously|typically|commonly) (?:used|adopted|employed)",
    "method": r"we (?:propose|introduce|develop|design|present)|our (?:approach|method|framework) (?:uses|leverages|consists|introduces)",
    "experimental setup": r"we (?:train|fine-tune|finetune|conduct (?:our )?experiments|evaluate (?:our|the|on)|use .{1,90}(?:dataset|benchmark|corpus|as (?:our |the )?backbone))|(?:our experiments|experiments) (?:are conducted|are performed|use)|we adopt .{1,80} as (?:our|the) (?:base|backbone)",
    "comparison": r"we (?:compare|evaluate .*? against)|compared (?:with|to)|relative to|(?:our|the|as) baselines?|outperforms?",
    "findings": r"(?:table|figure) \d+ (?:shows?|demonstrates?|reveals?|indicates?) that|our (?:results|experiments|analysis|findings) (?:show|suggest|demonstrate|indicate|reveal)|we (?:find|observe|demonstrate) that|results (?:show|indicate|demonstrate|suggest) that",
    "limitations": r"our (?:work|study|method|approach|experiments|evaluation|model) (?:is limited|does not|cannot|has|relies|focuses|requires)|we (?:only|did not|do not|cannot)|we acknowledge .*?limitations|one limitation|a limitation|limitations? of (?:our|this)",
    "future work": r"future (?:work|research|studies|directions?)|we (?:plan|intend) to|we leave",
}
CUES = {k: re.compile(r"\b(?:" + v + r")\b", re.I) for k, v in RULES.items()}
HEAD = re.compile(
    r"^(?:\d+(?:\.\d+)*\.?\s+)?(abstract|introduction|background|related work|methods?|methodology|proposed method[^\n]{0,32}|approach|main results|experiments and analysis|experiments?|datasets?|implementation details|baselines?|experimental (?:settings?|setup|results)|results(?: and discussion)?|discussion|conclusions?(?: and future work)?|limitations?(?: and future work)?|future work|references|bibliography|acknowledg(?:e)?ments)$",
    re.I,
)
PREFERRED = {
    "problem": "introduction",
    "method": "method|approach|introduction",
    "existing methods": "related work|background|introduction",
    "experimental setup": "experiment|setup|dataset|implementation",
    "comparison": "experiment|result",
    "findings": "result|conclusion|discussion",
    "limitations": "limitation|discussion",
    "future work": "future|conclusion|limitation",
}


REFERENT = re.compile(r"\b(?:table|fig(?:ure)?\.?)\s*[A-Z]?\d+[a-z]?\b", re.I)
MEASUREMENT = re.compile(
    r"\d+(?:\.\d+)?\s*(?:%|percent|points?\b|×|x\b)|\b(?:accuracy|score|F1|BLEU|ROUGE|perplexity) (?:of |by |to )?\d",
    re.I,
)
LABELS = {
    "method": "proposed method",
    "findings": "reported results",
    "comparison": "comparison with baselines",
}
EXTRACTOR = "field-rules-v5"


def candidates(pages):
    section = "Opening"
    options = []
    for number, page in enumerate(pages, 1):
        if section.lower() in ("references", "bibliography"):
            break
        section = "Body"
        start = 0
        headings = []
        for line in re.finditer(r"[^\n]+", page):
            match = HEAD.fullmatch(line[0].strip())
            # A wrapped paper title can end with "References" on its own line.
            if (
                match
                and number == 1
                and match[1].lower() in ("references", "bibliography")
            ):
                continue
            if match:
                headings.append((line.start(), line.end(), match[1]))
        for end, next_start, following in headings + [(len(page), len(page), section)]:
            if section.lower() in ("references", "bibliography"):
                return options
            if section.lower() not in (
                "abstract",
                "acknowledgments",
                "acknowledgements",
            ):
                block = page[start:end]
                for m in re.finditer(
                    r"\S.*?(?:[.!?](?=\s+[A-Z0-9“(]|\s*$)|\n\s*\n|\Z)", block, re.S
                ):
                    raw = m[0].rstrip()
                    if not 55 <= len(raw) <= 620 or not raw.endswith((".", "?", "!")):
                        continue
                    sentence = " ".join(re.sub(r"(?<=\w)-\n(?=[a-z])", "", raw).split())
                    if (
                        not sentence[0].isupper()
                        or sum(c.isalpha() for c in raw) < len(raw) * 0.57
                    ):
                        continue
                    if re.search(
                        r"^(?:in (?:this )?section|further discussion)|(?:is|are) (?:provided|discussed) in (?:appendix|section)",
                        sentence,
                        re.I,
                    ):
                        continue
                    for category, cue in CUES.items():
                        if (
                            section.lower() in ("related work", "background")
                            and category != "existing methods"
                        ):
                            continue
                        hit = cue.search(sentence)
                        if not hit:
                            continue
                        if category == "problem" and re.search(
                            r"\b(?:ablation|baselines?|sensitivity|the effect of|the impact of)\b",
                            sentence,
                            re.I,
                        ):
                            continue
                        if (
                            category == "limitations"
                            and "limitation" not in section.lower()
                            and not re.search(
                                r"limitation|our (?:work|study|method|approach|experiments|evaluation|model)",
                                sentence,
                                re.I,
                            )
                        ):
                            continue
                        if category == "experimental setup" and not re.search(
                            r"\b(?:train|trained|dataset|datasets|corpus|benchmarks?|training|fine-tune|task|tasks|models?|on|using|split)\b",
                            sentence,
                            re.I,
                        ):
                            continue
                        # Keep measured improvements tied to explicit source references.
                        if (
                            category in ("findings", "comparison")
                            and MEASUREMENT.search(sentence)
                            and not REFERENT.search(sentence)
                        ):
                            continue
                        score = (
                            4 * bool(re.search(PREFERRED[category], section, re.I))
                            + 2 * (hit.start() < 50)
                            + int(len(raw) < 360)
                            + 3
                            * (
                                category == "experimental setup"
                                and bool(
                                    re.search(
                                        "dataset|benchmark|corpus|training|train on",
                                        sentence,
                                        re.I,
                                    )
                                )
                            )
                            + 2 * (category == "problem" and number <= 2)
                            + 2
                            * (
                                category == "findings"
                                and bool(MEASUREMENT.search(sentence))
                            )
                            + 2
                            * bool(
                                REFERENT.search(sentence)
                                and category in ("findings", "comparison")
                            )
                            + int(
                                category == "method"
                                and re.search(
                                    "we (propose|introduce|develop)", sentence, re.I
                                )
                                is not None
                            )
                            + int(
                                category == "limitations"
                                and "limitation" in sentence.lower()
                            )
                        )
                        options.append(
                            (
                                score,
                                category,
                                number,
                                section,
                                start + m.start(),
                                len(raw),
                            )
                        )
            if end < len(page):
                section = following
            start = next_start
    return options


def excerpt(pages, option):
    _, _, page, _, start, length = option
    if (
        not 1 <= page <= len(pages)
        or start < 0
        or length <= 0
        or start + length > len(pages[page - 1])
    ):
        raise ValueError("Evidence outside source page")
    return pages[page - 1][start : start + length]


def select(options, pages, title, selector):
    # Preserve distinct evidence for each field. Only offer the model two
    # equally ranked spans. Neither model output nor labels alter source text.
    chosen = {}
    used = set()
    grouped = {k: [] for k in RULES}
    for option in sorted(options, key=lambda x: -x[0]):
        grouped[option[1]].append(option)
    unresolved = {}
    for kind in (
        "method",
        "findings",
        "problem",
        "limitations",
        "experimental setup",
        "comparison",
        "existing methods",
        "future work",
    ):
        available = [o for o in grouped[kind] if (o[2], o[4]) not in used]
        if not available:
            unresolved[kind] = "no distinct passage"
            continue
        chosen_option = available[0]
        route = "rule"
        if len(available) > 1 and available[0][0] == available[1][0]:
            pair = available[:2]
            choice = None
            if kind in ("method", "findings", "limitations", "problem"):
                choice = selector.choose(
                    title, LABELS.get(kind, kind), [excerpt(pages, o) for o in pair]
                )
            if choice == "C":
                unresolved[kind] = "model abstained"
                continue
            if choice:
                chosen_option = pair[int(choice == "B")]
                route = "model"
            else:
                route = "tied"
        _, _, page, section, start, length = chosen_option
        raw = excerpt(pages, chosen_option)
        chosen[kind] = dict(
            page=page,
            section=section,
            start=start,
            length=length,
            text=raw,
            selection=route,
            references=REFERENT.findall(raw),
        )
        used.add((page, start))
    return {k: chosen[k] for k in RULES if k in chosen}, unresolved


def extract(path):
    result = subprocess.run(
        ["pdftotext", "-enc", "UTF-8", str(path), "-"],
        capture_output=True,
        timeout=40,
        check=True,
    )
    text = result.stdout.decode("utf8")
    return text.removesuffix("\f").split("\f")


def validate(pages, title):
    import unicodedata

    def norm(s):
        # Proceedings metadata sometimes retains TeX around the actual title.
        s = re.sub(
            r"\\(?:textit|textbf|mathrm|mathbf|mathit|rightarrow|to)(?=[^a-z]|$)", "", s
        )
        return "".join(
            c for c in unicodedata.normalize("NFKD", s).casefold() if c.isalnum()
        )

    if len(pages) < 2 or not norm(title) or norm(title) not in norm(pages[0][:2500]):
        raise ValueError("Missing full text or title mismatch")
    body = "".join(pages[1:])
    if (
        len(re.findall(r"[A-Za-z]{3,}", body)) < 180
        or body.count("\ufffd") > len(body) * 0.01
    ):
        raise ValueError("Insufficient readable body text")


VERSION = "poppler-utf8-v2"


def process(db, folder, p, selector):
    url = pdf_url(p)
    path = pdf_file(folder, url)
    if not path.is_file():
        raise ValueError("Full text unavailable")
    with path.open("rb") as f:
        import hashlib

        check_pdf(f)
        digest = hashlib.file_digest(f, "sha256").hexdigest()
    key = VERSION + ":" + digest
    cached = db.execute(
        "SELECT content,pointers FROM documents WHERE key=?", (key,)
    ).fetchone()
    if cached:
        blob, refs = cached
        data = zlib.decompress(blob)
        pages = json.loads(data)
        validate(pages, p["title"])
        stored = json.loads(refs)
        if stored.get("version") == EXTRACTOR:
            options = stored["options"]
        else:
            options = None
    else:
        pages = extract(path)
        validate(pages, p["title"])
        options = None
        data = json.dumps(pages, ensure_ascii=False, separators=(",", ":")).encode()
        blob = zlib.compress(data, 3)
        if zlib.decompress(blob) != data:
            raise ValueError("Compression verification failed")
    if options is None:
        options = candidates(pages)
        refs = json.dumps(
            dict(version=EXTRACTOR, options=options), separators=(",", ":")
        )
        with db:
            db.execute(
                """INSERT INTO documents VALUES (?,?,?)
              ON CONFLICT(key) DO UPDATE SET pointers=excluded.pointers""",
                (key, blob, refs),
            )
    evidence, unresolved = select(options, pages, p["title"], selector)
    return dict(
        id=p["id"],
        title=p["title"],
        venue=p.get("venue", ""),
        areas=json.loads(p.get("matches", "[]")),
        unresolved=unresolved,
        url=p["url"],
        pdf=url,
        sha256=digest,
        pages=len(pages),
        raw_bytes=len(data),
        compressed_bytes=len(blob),
        evidence=evidence,
    ), bool(cached)


def publish(db, run, accepted):
    """Swap the current inventory and its field index in one transaction."""
    db.executescript(
        """
        PRAGMA foreign_keys=ON;
        CREATE TABLE IF NOT EXISTS paper_profiles(
            paper_id INTEGER PRIMARY KEY REFERENCES active_papers(paper_id) ON DELETE CASCADE,
            title TEXT NOT NULL, venue TEXT NOT NULL, areas TEXT NOT NULL,
            pages INTEGER NOT NULL, pdf_url TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS evidence_fields(
            paper_id INTEGER REFERENCES active_papers(paper_id) ON DELETE CASCADE,
            field TEXT NOT NULL, selection TEXT NOT NULL, page INTEGER,
            section TEXT, start INTEGER, length INTEGER, citations TEXT,
            PRIMARY KEY(paper_id,field));
        CREATE INDEX IF NOT EXISTS by_evidence_field ON evidence_fields(field,selection);
    """
    )

    def fields():
        for item in accepted:
            for field in RULES:
                ref = item["evidence"].get(field)
                if ref is None:
                    yield item["id"], field, item["unresolved"][
                        field
                    ], None, None, None, None, None
                else:
                    yield (
                        item["id"],
                        field,
                        ref["selection"],
                        ref["page"],
                        ref["section"],
                        ref["start"],
                        ref["length"],
                        json.dumps(ref["references"]),
                    )

    with db:
        db.execute("DELETE FROM active_papers")
        db.executemany(
            "INSERT INTO active_papers VALUES (?,?,?,?)",
            ((p["id"], run, p["url"], VERSION + ":" + p["sha256"]) for p in accepted),
        )
        db.executemany(
            "INSERT INTO paper_profiles VALUES (?,?,?,?,?,?)",
            (
                (
                    p["id"],
                    p["title"],
                    p["venue"],
                    json.dumps(p["areas"]),
                    p["pages"],
                    p["pdf"],
                )
                for p in accepted
            ),
        )
        db.executemany("INSERT INTO evidence_fields VALUES (?,?,?,?,?,?,?,?)", fields())


def build(papers, out, run, model_budget=0):

    out.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(out / "text.db")
    db.execute(
        "CREATE TABLE IF NOT EXISTS documents(key TEXT PRIMARY KEY,content BLOB NOT NULL,pointers TEXT NOT NULL)"
    )
    db.execute(
        "CREATE TABLE IF NOT EXISTS active_papers(paper_id INTEGER PRIMARY KEY,run_id INTEGER,url TEXT,document_key TEXT REFERENCES documents(key))"
    )
    selector = Selector(db, model_budget)
    excluded = []
    accepted = []
    hits = 0
    try:
        for p in papers:
            try:
                item, hit = process(db, out, p, selector)
            except (
                ValueError,
                OSError,
                subprocess.SubprocessError,
                zlib.error,
            ) as error:
                reason = (
                    str(error)
                    if isinstance(error, ValueError)
                    else type(error).__name__
                )
                excluded.append(dict(id=p["id"], reason=reason))
                print(f"Skipped {p['id']} ({error})", file=sys.stderr)
                continue
            accepted.append(item)
            hits += hit
        publish(db, run, accepted)
    finally:
        db.close()
    summary = dict(
        run=run,
        accepted=len(accepted),
        attempted=len(papers),
        coverage={k: sum(k in p["evidence"] for p in accepted) for k in RULES},
        selections=dict(
            Counter(v["selection"] for p in accepted for v in p["evidence"].values())
        ),
        skipped=len(papers) - len(accepted),
        pages=sum(p["pages"] for p in accepted),
        raw_bytes=sum(p["raw_bytes"] for p in accepted),
        compressed_bytes=sum(p["compressed_bytes"] for p in accepted),
        passages=sum(len(p["evidence"]) for p in accepted),
    )
    (out / "evidence.json").write_text(
        json.dumps(dict(summary, papers=accepted), ensure_ascii=False, indent=2),
        encoding="utf8",
    )
    render(out, accepted, summary)
    (out / "exclusions.json").write_text(json.dumps(excluded, indent=2))
    print(
        dict(
            summary,
            cache_hits=hits,
            model_calls=selector.calls,
            model_hits=selector.hits,
        )
    )
    return accepted


def render(out, items, summary):
    """Keep the review file offline and render only the current result page."""
    payload = dict(
        summary=summary,
        labels=LABELS,
        fields=list(RULES),
        papers=[
            dict(p, local=pdf_file(out, p["pdf"]).relative_to(out).as_posix())
            for p in items
        ],
    )
    content = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).replace(
        "<", "\\u003c"
    )
    template = Path(__file__).with_name("paper_text.html").read_text(encoding="utf8")
    (out / "evidence.html").write_text(
        template.replace("__DATA__", content), encoding="utf8"
    )


if __name__ == "__main__":
    raise SystemExit(0 if build(*inputs()) else 1)
