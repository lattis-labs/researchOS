from importlib.util import find_spec
import sqlite3
from unittest import TestCase, skipUnless
from scripts import paper_graph as g


def paper(pid, **fields):
    return dict(
        id=pid,
        title="Paper " + str(pid),
        url=f"https://example.org/{pid}",
        venue="ACL",
        sha256=str(pid),
        areas=["agents"],
        evidence={
            k: dict(page=1, start=0, length=len(v), selection="rule", text=v)
            for k, v in fields.items()
        },
    )


class DatasetTests(TestCase):
    def test_separate_variants_and_boundaries(self):
        data = g.datasets(
            [
                paper(
                    1, comparison="MMLU-Pro, HumanEval+ and NotGSM8K on these tasks."
                ),
                paper(2, findings="MMLU and HumanEval."),
            ]
        )
        self.assertEqual(set(data), {"MMLU-Pro", "MMLU", "HumanEval", "HumanEval+"})
        self.assertEqual(data["MMLU"], {2: "findings"})

    def test_reject_mixed_or_negated_directions(self):
        for text in [
            "Higher accuracy but lower latency",
            "No increase in accuracy",
            "Accuracy rose and fell",
            "Latency and throughput fell",
        ]:
            self.assertIsNone(g.direction(text))


@skipUnless(find_spec("numpy"), "Install the relevance dependencies")
class GraphTests(TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)

    def links(self, papers):
        v, _ = g.embed(self.db, papers, lambda texts: [[1, 0] for _ in texts])
        return g.connect(papers, v, g.datasets(papers))

    def test_directions_require_same_metric_and_benchmark(self):
        first = paper(1, findings="Compression increased accuracy on GSM8K.")
        for text, expected in [
            ("Compression reduced accuracy on GSM8K.", True),
            ("Compression reduced accuracy on MMLU.", False),
            ("Compression reduced latency on GSM8K.", False),
        ]:
            links = self.links([first, paper(2, findings=text)])
            self.assertEqual(any(x["kind"] == "direction" for x in links), expected)
            self.assertEqual(sum(x["kind"] == "results" for x in links), 1)

    def test_leads_are_directed_and_no_self_or_generic_links(self):
        a = paper(
            9,
            limitations="Compression remains expensive.",
            method="Compression with pruning.",
        )
        a["evidence"]["limitations"]["selection"] = "tied"
        b = paper(2, method="Accelerating compression.")
        c = paper(3, method="We propose a novel model.")
        links = self.links([a, b, c])
        self.assertEqual(
            [
                (x["source"], x["target"], x["tied"])
                for x in links
                if x["kind"] == "lead"
            ],
            [(9, 2, True)],
        )
        self.assertTrue(
            all(
                e["source"] != e["target"] and 3 not in (e["source"], e["target"])
                for e in links
            )
        )
        g.save(self.db, [a, b, c], links, {}, dict(run=1))
        g.save(self.db, [c], [], {}, dict(run=2))
        self.assertEqual(self.db.execute("SELECT count(*) FROM links").fetchone()[0], 0)
        self.assertEqual(self.db.execute("PRAGMA foreign_key_check").fetchall(), [])

    def test_reuses_normalized_passages(self):
        ps = [paper(1, problem="Test words"), paper(2, problem="Test\nwords")]
        _, count = g.embed(self.db, ps, lambda texts: [[1, 0] for _ in texts])
        self.assertEqual(count, 1)
        _, count = g.embed(self.db, ps, self.fail)
        self.assertEqual(count, 0)
