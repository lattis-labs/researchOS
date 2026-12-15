from __future__ import annotations
from enum import StrEnum
from typing import Protocol, Any

class State(StrEnum):
    SCOUT = "scout"
    TOPICS = "topics"
    GAPS = "gaps"
    SCIENTIST = "scientist"
    CRITIC = "critic"
    REVIEW_READY = "review_ready"
    APPROVED = "approved"
    REJECTED = "rejected"
    BLOCKED = "blocked"
    DEMO_COMPLETE = "demo_complete"

TERMINAL = {State.REVIEW_READY, State.APPROVED, State.REJECTED,
            State.BLOCKED, State.DEMO_COMPLETE}

class ValidationError(ValueError):
    pass

class Source(Protocol):
    def collect(self) -> dict[str, Any]: ...

class ResearchBackend(Protocol):
    """Replace fixture backend with a model/tool implementation returning JSON."""
    def generate(self, role: str, instruction: str, context: dict) -> dict: ...

def require(condition: bool, message: str):
    if not condition:
        raise ValidationError(message)

def texts(obj: dict, keys: tuple[str, ...]):
    for key in keys:
        require(isinstance(obj.get(key), str) and bool(obj[key].strip()),
                f"Missing or empty field: {key}")

def ids(items: list, key: str):
    require(isinstance(items, list) and bool(items), f"No {key} records")
    require(all(isinstance(item, dict) for item in items), f"Invalid {key} object")
    for item in items:
        texts(item, (key,))
    values = [item[key] for item in items]
    require(len(set(values)) == len(values), f"Duplicate {key}")
    return set(values)

def valid_refs(refs: list, allowed: set, kind: str):
    require(isinstance(refs, list) and bool(refs), f"No {kind} references")
    require(all(isinstance(x, str) and x in allowed for x in refs),
            f"Unknown {kind} reference")

def validate(state: State, out: dict, context: dict):
    require(isinstance(out, dict), "Agent output must be a JSON object")
    if state == State.SCOUT:
        papers = out.get("papers")
        ids(papers, "paper_id")
        for p in papers:
            texts(p, ("title", "abstract", "source", "canonical_url", "publication_status"))
            require(p["publication_status"] in {"accepted", "published", "preprint", "unknown", "fixture"}, "Unknown publication status")
        require(isinstance(out.get("fixture"), bool), "Explicit fixture flag required")
    elif state == State.TOPICS:
        topics = out.get("topics")
        ids(topics, "topic_id")
        known = ids(context["scout"]["papers"], "paper_id")
        for t in topics:
            texts(t, ("name", "description"))
            valid_refs(t.get("paper_ids"), known, "paper")
    elif state == State.GAPS:
        gaps = out.get("gaps")
        ids(gaps, "gap_id")
        papers = {p["paper_id"]: p for p in context["scout"]["papers"]}
        topics = ids(context["topics"]["topics"], "topic_id")
        for g in gaps:
            texts(g, ("topic_id", "question", "novelty_scope", "uncertainty"))
            require(g["topic_id"] in topics, "Unknown topic")
            evidence = g.get("evidence")
            require(isinstance(evidence, list) and bool(evidence), "No gap evidence")
            for e in evidence:
                texts(e, ("paper_id", "passage"))
                require(e["paper_id"] in papers, "Unknown paper evidence")
                require(e["passage"] in papers[e["paper_id"]]["abstract"],
                        "Quoted evidence not present in stored source")
    elif state == State.SCIENTIST:
        idea = out.get("idea")
        require(isinstance(idea, dict), "Missing idea")
        texts(idea, ("idea_id", "gap_id", "title", "hypothesis", "method", "baseline",
                     "dataset_plan", "metric", "compute_budget", "disconfirming_result"))
        known = ids(context["gaps"]["gaps"], "gap_id")
        require(idea["gap_id"] in known, "Unknown gap")
        old = context.get("scientist", {}).get("idea")
        if old:
            require(old["idea_id"] == idea["idea_id"], "Revision must preserve idea ID")
    elif state == State.CRITIC:
        texts(out, ("idea_id", "verdict", "rationale"))
        require(out["idea_id"] == context["scientist"]["idea"]["idea_id"], "Wrong idea")
        require(out["verdict"] in {"advance", "revise", "reject"}, "Invalid verdict")
        require(isinstance(out.get("issues"), list), "Missing issues list")
        require(isinstance(out.get("gates"), dict), "Missing gates")
        required = {"evidence", "novelty", "falsifiability", "baseline", "feasibility"}
        require(required <= set(out["gates"]), "Missing mandatory gates")
        require(all(type(out["gates"][k]) is bool for k in required), "Gates must be boolean")
        if out["verdict"] == "advance":
            require(all(out["gates"][k] for k in required), "Advance with failed gate")
