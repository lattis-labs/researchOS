"""Assign topics from the paper's focus, ignoring generic reporting language."""

import re

# A title is strong evidence. In an abstract, accept only specific terms in a
# sentence describing the authors' work, never a bare mention of a benchmark.
TOPICS = {
    "continual-learning": (
        r"continual(?:ly)? (?:learning|pretraining|pre training|training|adaptation|fine tuning|"
        r"knowledge|agents?|named entity recognition)|catastrophic forgetting|"
        r"incremental learning|lifelong learning|experience replay|continual structure learning"
    ),
    "distillation": r"distill(?:ation|ing|ed)?|teacher student|knowledge transfer from",
    "efficiency": (
        r"quantiz\w*|quantis\w*|speculative (?:decoding|sampling|generation)|kv cache\w*|"
        r"key value cach\w*|token (?:pruning|compression|merging)|context compression|"
        r"inference (?:efficiency|acceleration|costs?|latency|speed)|(?:faster|efficient|"
        r"accelerat\w*|low latency|adaptive) (?:\w+ ){0,3}(?:inference|decoding|generation)|"
        r"llm serving|early exit|llm pruning|attention sinks|query routing|efficient streaming|"
        r"structured pruning|(?:llm|language model|weight|model) compression|low bit (?:llms?|"
        r"models?|inference)|compressing (?:llms?|large language models?)|qat|"
        r"prompt compression|inference acceleration"
    ),
    "personalization": (
        r"personali[sz]\w*|user (?:level )?(?:preferences?|alignment|profiles?|modeling|"
        r"modelling|adaptation)|individual preferences?|recommender systems?|"
        r"recommendation systems?|user specific"
    ),
    "retrieval": (
        r"retrieval|retriever\w*|rag|rerank\w*|re ranking|knowledge (?:editing|updates?|"
        r"updating)|document ranking|long context|context window extension|"
        r"citation (?:validation|attribution|verification)"
    ),
    "agents": (
        r"agents?|agentic|tool (?:use|using|calling|learning|invocation|selection|augmented)|"
        r"function calling|web navigation|(?:llm|language model) (?:based )?(?:planners?|"
        r"planning)|multiagent"
    ),
    "reasoning": (
        r"reasoning|chain of thought|test time (?:scaling|compute)|tree of thoughts?|"
        r"theorem proving|math(?:ematical)? problem solving|thought chains?|self consistency|"
        r"proof generation"
    ),
    "post-training": (
        r"post training(?! quantiz| quantis)|fine ?tun(?:ing|ed)|instruction (?:tuning|"
        r"following)|reinforcement learning|(?:policy|preference) optimization|"
        r"preference (?:learning|alignment)|reward (?:model\w*|learning|design)|rlhf|rlaif|dpo|"
        r"grpo|sft|lora|qlora|human feedback|human preferences?|(?:model|llm|safety|value|"
        r"language model) alignment|aligning (?:large )?language models"
    ),
    "architecture": (
        r"mixture of experts?|moe|\w+moe|state space models?|transformer xl|"
        r"transformer architectures?|scaling laws?|attention heads?|attention mechanisms?|"
        r"sparse attention|linear attention|model architectures?|language model architectures?|"
        r"diffusion (?:large )?language models?|memory efficient llm training|"
        r"efficient large language model training"
    ),
    "evaluation": (
        r"hallucinat\w*|factuality|calibration|uncertainty quantification|"
        r"llms? as (?:a )?judges?|llm judges?|llm evaluators?|evaluation (?:metrics?|"
        r"frameworks?|benchmarks?|protocols?)|faithfulness|robustness|reliability|"
        r"factual consistency"
    ),
}
_TITLE_ONLY = {
    "evaluation": (
        r"benchmark\w*|\w+bench|evaluat(?:e|ing|ion|ions)|assessing|measuring|red teaming|"
        r"stress testing|evaluators?|judges?|judgelm|jailbreaks?|measure stereotypes|"
        r"quantifying the persona effect"
    ),
    "post-training": r"alignment|aligning|rl|preference modelling",
    "agents": r"planners?|planning",
    "personalization": r"recommendation",
    "architecture": r"transformers?|neural architectures?",
    "efficiency": r"depth efficiently|decoding speed|inference time efficiency",
}
_FOCUS = re.compile(
    r"\b(?:we (?:also )?(?:propose|introduce|develop|present|design|investigate|study|explore|focus on)|"
    r"(?:this (?:paper|work|study)|our (?:method|approach)) (?:proposes|introduces|studies|addresses|focuses on|investigates))\b",
    re.I,
)


def _compile(patterns):
    return {
        key: re.compile(r"\b(?:" + pattern + r")\b")
        for key, pattern in patterns.items()
    }


_RULES = _compile(TOPICS)
_TITLE_RULES = _compile(_TITLE_ONLY)


def _text(value):
    return re.sub(r"[^a-z0-9]+", " ", value.casefold()).strip()


def research_areas(title, abstract=""):
    """Return up to two title matches, or one method-specific abstract match."""
    text = _text(title)
    hits = {}
    for rules in (_RULES, _TITLE_RULES):
        for area, rule in rules.items():
            match = rule.search(text)
            if match:
                hits[area] = min(hits.get(area, len(text)), match.start())
    if hits:
        return sorted(hits, key=hits.get)[:2]

    for sentence in re.split(r"(?<=[.!?])\s+", abstract or ""):
        focus = _FOCUS.search(sentence)
        if not focus:
            continue
        # Avoid tagging from baselines, implementation details and reported scores.
        statement = _text(sentence[focus.end() :])
        statement = re.split(
            r"\b(?:compared (?:to|with)|outperform\w*|across|evaluated on|on the benchmark|achiev\w*)\b",
            statement,
        )[0][:220]
        matches = [
            (m.start(), area)
            for area, rule in _RULES.items()
            if (m := rule.search(statement))
        ]
        if matches:
            return [min(matches)[1]]
    return []
