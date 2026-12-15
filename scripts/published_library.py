"""Select published papers by topic-specific author citation totals."""
from collections import Counter, defaultdict
from math import ceil
import re


def eligible(paper, record):
    if not record or paper["kind"] != "Indexed work":
        return False
    return (
        record["isPublished"] is True and record["version"] == "publishedVersion"
        and record["retracted"] is False
        and record["type"] in {"conference-paper", "article", "review"}
        and record["source"] in {"journal", "conference"}
        and record["url"] == paper["url"]
        and paper["url"].startswith(("https://doi.org/", "https://proceedings.neurips.cc/",
                                     "https://proceedings.iclr.cc/"))
        and not re.search(r"rxiv|preprint|ssrn|qeios|10\.48550/|10\.36227/|10\.20944/",
                          record["venue"] + " " + paper["url"], re.I)
    )


def select_library(indexed, evidence):
    totals = defaultdict(Counter)
    candidates = []
    for p in indexed:
        record = evidence.get(p["id"].removeprefix("oa-"))
        if not eligible(p, record):
            continue
        authors = {key: name for key, name in record["authors"].items()
                   if re.fullmatch(r"A[0-9]+", key) and name}
        p = dict(p, survey=p["survey"] and "survey data" not in p["title"].lower())
        candidates.append((p, record, authors))
        for topic in p["topics"]:
            for author in authors:
                totals[topic, p["survey"]][author] += p["citations"] / len(authors)

    # Fractional credit per coauthor, with ties included at the top-quintile boundary.
    cutoff = {topic: scores.most_common(ceil(len(scores) / 5))[-1][1]
              for topic, scores in totals.items() if scores}
    selected = []
    for p, record, authors in candidates:
        leaders = {}
        for topic in p["topics"]:
            group = (topic, p["survey"])
            if group not in cutoff:
                continue
            scores = totals[group]
            qualifying = [key for key in authors if scores[key] > 0 and scores[key] >= cutoff[group]]
            if qualifying:
                leaders[topic] = [dict(id=k, name=authors[k], score=round(scores[k], 2))
                                  for k in sorted(qualifying, key=scores.get, reverse=True)]
        if not leaders:
            continue
        selected.append(dict(p, topics=list(leaders), leaders=leaders, venue=record["venue"],
                             authors=", ".join(authors.values()),
                             kind="Journal" if record["source"] == "journal" else "Proceedings"))
    return selected
