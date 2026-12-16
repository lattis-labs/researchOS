import json
from pathlib import Path
import unittest

from scripts.research_areas import TOPICS, research_areas


class AreaTests(unittest.TestCase):
    def test_reporting_language_is_not_an_area(self):
        abstract = (
            "LLM agents are popular. We evaluate our method on reasoning benchmarks."
        )
        self.assertEqual(research_areas("LLMs for event logistics", abstract), [])
        self.assertEqual(research_areas("LLM Tool Calling", abstract), ["agents"])

    def test_title_specificity_and_hyphens(self):
        self.assertEqual(
            research_areas("Post-training Quantization for LLMs"), ["efficiency"]
        )
        self.assertEqual(research_areas("LLM-as-a-Judge"), ["evaluation"])
        self.assertEqual(
            research_areas("Efficient KV-Cache Compression"), ["efficiency"]
        )
        self.assertEqual(research_areas("Reward Models for LLMs"), ["post-training"])
        self.assertEqual(
            research_areas("Self-Distillation Enables Continual Learning"),
            ["distillation", "continual-learning"],
        )

    def test_use_method_statement_without_borrowing_comparison_topics(self):
        title = "Improving LLM Answers"
        self.assertEqual(
            research_areas(title, "We propose a retrieval-augmented model."),
            ["retrieval"],
        )
        self.assertEqual(
            research_areas(title, "We propose a model compared with LLM agents."), []
        )

    def test_export_only_has_known_areas(self):
        path = (
            Path(__file__).resolve().parents[1] / "apps/researchos-web/workflow-data.js"
        )
        data = json.loads(
            path.read_text().split("window.RS.workflowData = ")[1].strip()[:-1]
        )
        areas = set()
        for paper in data["papers"]:
            self.assertTrue(1 <= len(paper["topics"]) <= 2, paper["title"])
            self.assertEqual(len(set(paper["topics"])), len(paper["topics"]))
            areas.update(paper["topics"])
        self.assertEqual(areas, set(TOPICS))
