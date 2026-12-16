"""Select published papers by topic-specific author citation totals."""
from collections import Counter, defaultdict
from math import ceil
import re

if __package__:
    from .research_areas import research_areas
else:
    from research_areas import research_areas


def publication_link(url, record):
    if url.startswith(("https://doi.org/", "https://proceedings.neurips.cc/",
                       "https://proceedings.iclr.cc/", "https://proceedings.mlr.press/",
                       "https://aclanthology.org/")):
        return True
    return bool(re.fullmatch(r"https://openreview\.net/forum\?id=[A-Za-z0-9_-]+", url)
                and record["venue"] in {"International Conference on Learning Representations",
                                        "Transactions on machine learning research"})


def eligible(paper, record):
    if not record or paper["kind"] != "Indexed work":
        return False
    return (
        record["isPublished"] is True and record["version"] == "publishedVersion"
        and record["retracted"] is False
        and record["type"] in {"conference-paper", "article", "review"}
        and record["source"] in {"journal", "conference"}
        and record["url"] == paper["url"]
        and publication_link(paper["url"], record)
        and not re.search(r"rxiv|preprint|ssrn|qeios|10\.48550/|10\.36227/|10\.20944/",
                          record["venue"] + " " + paper["url"], re.I)
    )


def select_library(indexed, evidence, *, recent_only=False, all_published=False):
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
        if recent_only:
            if not p["topics"] or not p["date"].startswith(("2025-", "2026-")):
                continue
        elif not p["topics"] or (not all_published and not leaders):
            continue
        selected.append(dict(p, topics=p["topics"] if recent_only or all_published else list(leaders), leaders=leaders, venue=record["venue"],
                             authors=record.get("authorLine") or ", ".join(authors.values()) or p["authors"],
                             kind="Journal" if record["source"] == "journal" else "Proceedings"))
    return selected

# ICORE 2026. Exact publication venue AND main-track identifier are required.
# https://portal.core.edu.au/conf-ranks/?by=acronym&search=ACL (substitute acronym).
ASTAR = {
    "International Conference on Machine Learning": ("ICML", r"proceedings\.mlr\.press/v(?:70|80|97|162|202|235|267|306)/[a-z0-9-]+\.html"),
    "International Conference on Learning Representations": ("ICLR", r"(?:proceedings\.iclr\.cc/paper_files/paper/\d{4}/hash/[0-9a-f]{32}-Abstract-Conference\.html|openreview\.net/forum\?id=[\w-]+)"),
    "neural information processing systems": ("NeurIPS", r"(?:proceedings\.neurips\.cc/paper_files/paper/\d{4}/hash/[0-9a-f]{32}-Abstract(?:-Conference)?\.html|doi\.org/10\.52202/(?:068431|075280|079017|085713)-\d+)"),
    "Proceedings of the conference - Association for Computational Linguistics. Meeting": ("ACL", r"doi\.org/10\.18653/v1/(?:p\d{2}-[12]\d{3}|\d{4}\.acl-(?:long|short|main)\.\d+)"),
    "Conference on Empirical Methods in Natural Language Processing (EMNLP)": ("EMNLP", r"doi\.org/10\.18653/v1/(?:d\d{2}-1\d{3}|\d{4}\.emnlp-main\.\d+)"),
    "Proceedings of the AAAI Conference on Artificial Intelligence": ("AAAI", r"doi\.org/10\.1609/aaai\.v\d+i\d+\.\d+"),
    "International Joint Conference on Artificial Intelligence": ("IJCAI", r"doi\.org/10\.24963/ijcai\.\d{4}/\d+"),
    "International ACM SIGIR Conference on Research and Development in Information Retrieval (SIGIR)": ("SIGIR", r"doi\.org/10\.1145/3626772\.\d+"),
}

LLM_TITLE = re.compile(
    r"\b(?:llms?|mllms?|language models?|language agents?|gpt\w*|chatgpt|llama\w*|"
    r"bert|retrieval.augmented generation|in.context learning|chain.of.thought|"
    r"instruction tuning|rlhf|direct preference optimization)\b",re.I)
FOUNDATIONS = {
    "Attention Is All You Need", "Self-Distillation Enables Continual Learning",
    "SimPO: Simple Preference Optimization with a Reference-Free Reward",
    "ORPO: Monolithic Preference Optimization without Reference Model",
    "SFT Memorizes, RL Generalizes: A Comparative Study of Foundation Model Post-training",
}


# The indexed library also tracks related methods used in its research areas.
# Keep this broader relevance check separate from the incoming proceedings feed.
RELATED_METHOD = re.compile(
    r"\b(?:continual learning|continual structure learning|continual named entity recognition|"
    r"distillation|foundation models?|language-models?|preference optimization|"
    r"hardware-aware transformers)\b", re.I
)


def astar_venue(paper, record):
    if not eligible(paper,record) or record["source"] != "conference":
        return None
    if not (LLM_TITLE.search(paper["title"]) or paper["title"] in FOUNDATIONS
            or (paper["topics"] and RELATED_METHOD.search(paper["title"]))):
        return None
    rule=ASTAR.get(record["venue"])
    if rule and re.fullmatch("https://"+rule[1],paper["url"]):
        return rule[0]
    return None


def select_astar(indexed,evidence,**options):
    subset=[]
    for p in indexed:
        venue=astar_venue(p,evidence.get(p["id"].removeprefix("oa-")))
        if venue and p["topics"]:
            areas = research_areas(p["title"])
            if areas:
                subset.append(dict(p, conference=venue, topics=areas))
    return select_library(subset,evidence,**options)
