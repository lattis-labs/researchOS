import json
from pathlib import Path

PROMPTS = {
 "topics": """Identify research areas from supplied papers. Return JSON {topics: [{topic_id,name,description,paper_ids}]}. Use only known paper IDs. Do not invent trend counts.""",
 "gaps": """Identify scoped unresolved questions. Return JSON {gaps:[{gap_id,topic_id,question,novelty_scope,uncertainty,evidence:[{paper_id,passage}]}]}. Evidence passages must be exact excerpts from supplied abstracts. Do not claim verified novelty without a counter-search; state uncertainty.""",
 "scientist": """Return JSON {idea:{idea_id,gap_id,title,hypothesis,method,baseline,dataset_plan,metric,compute_budget,disconfirming_result}}. If critique is present revise the same idea ID. Design a falsifiable pilot; never invent results.""",
 "critic": """Independently inspect the topic, source evidence, gap and proposal. Return JSON {idea_id,verdict,rationale,issues,gates:{evidence,novelty,falsifiability,baseline,feasibility}}. Verdict advance/revise/reject. Advance only if all gates pass; insufficient evidence means revise/reject. No acceptance-probability estimates."""
}

class JsonFileSource:
    """Offline data ingestion; source file explicitly labels synthetic fixtures."""
    def __init__(self, path):
        self.path = Path(path)
    def collect(self):
        return json.loads(self.path.read_text())

class FixtureBackend:
    """Scripted synthetic actors for runtime tests, not scientific inference."""
    def generate(self, role, instruction, context):
        if not context["scout"]["fixture"]:
            raise ValueError("Fixture backend cannot analyze live evidence")
        if role == "topics":
            return {"topics": [{"topic_id":"T1","name":"Synthetic adaptation topic","description":"Synthetic workflow demonstration", "paper_ids":["P1","P2"]}]}
        if role == "gaps":
            return {"gaps":[{"gap_id":"G1","topic_id":"T1","question":"Does diversity matter at equal token budgets?", "novelty_scope":"Synthetic; no real novelty search", "uncertainty":"Unverified", "evidence":[{"paper_id":"P1","passage":"Token budgets were not matched."}]}]}
        if role == "scientist":
            revision = "critic" in context
            return {"idea":{"idea_id":"I1","gap_id":"G1","title":"Synthetic diversity pilot","hypothesis":"Matched-budget diversity improves retention","method":"Compare repeated and diverse samples with equal training tokens","baseline":"Matched-token repeated samples with identical steps, seeds and optimizer" if revision else "Standard fine-tuning","dataset_plan":"Synthetic example only; actual datasets must be validated","metric":"Old-task retention and new-task score","compute_budget":"Illustrative cap; not a compute estimate","disconfirming_result":"No improvement in retention with comparable new-task performance"}}
        if role == "critic":
            revised = "Matched-token" in context["scientist"]["idea"]["baseline"]
            # Synthetic gates deliberately cannot establish real novelty.
            # A first revise tests the bounded loop; afterwards reject rather than approve.
            return {"idea_id":"I1","verdict":"reject" if revised else "revise",
                    "rationale":"Fixture cannot establish real novelty." if revised else "Use a matched-budget baseline.",
                    "issues":["Real literature and dataset validation missing"] if revised else ["Baseline insufficient"],
                    "gates":{"evidence":True,"novelty":False,"falsifiability":True,"baseline":revised,"feasibility":False}}
        raise ValueError(role)
