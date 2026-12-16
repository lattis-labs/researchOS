from importlib.util import find_spec
from pathlib import Path
import json
import tempfile
import unittest

from scripts import inventory, relevance


@unittest.skipUnless(find_spec("numpy"), "Install scripts/requirements-relevance.txt")
class RelevanceTests(unittest.TestCase):
    def setUp(self):
        self.db = inventory.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.execute(
            "INSERT INTO areas VALUES ('retrieval','Retrieval','Retrieval')"
        )
        self.db.execute(
            """INSERT INTO discovery_runs(id,start_date,end_date,mode,status)
                    VALUES(1,'2026-06-16','2026-12-16','replay','complete')"""
        )

    def test_rank_keeps_uncertainty_and_provenance_separate(self):
        import numpy as np

        base = dict(status="proceedings", possible_duplicate=False, abstract="text")
        papers = [
            dict(base, id=1),
            dict(base, id=2, status="indexed-published"),
            dict(base, id=3, possible_duplicate=True),
            dict(base, id=4, abstract=""),
            dict(base, id=5),
        ]
        matrix = np.array([[1.0, 0.0]] * 4 + [[0.72, 0.694], [1.0, 0.0], [0.0, 1.0]])
        rows = list(relevance.rank(papers, ["retrieval"], matrix))
        self.assertEqual(
            [r["decision"] for r in rows],
            ["review", "hold", "hold", "missing abstract", "uncertain"],
        )
        self.assertEqual(json.loads(rows[-1]["matches"]), [])

    def test_review_without_keyword_and_reuse(self):
        self.db.execute(
            """INSERT INTO discovery_papers(id,run_id,title,url,venue,published,date_kind,status,possible_duplicate)
        VALUES (1,1,'Grounded <script>','https://example.org','ACL','2026-07','month','proceedings',0)"""
        )
        self.db.execute(
            "INSERT INTO paper_abstracts VALUES (1,'Grounding answers with evidence.')"
        )

        def encode(texts):
            return [[0, 1] if t in relevance.BACKGROUND else [1, 0] for t in texts]

        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)
            result = relevance.analyze(self.db, 1, path, encode)
            self.assertEqual(result["keyword_misses"], 1)
            self.assertNotIn("Grounded <script>", (path / "relevance.html").read_text())
            self.assertEqual(
                relevance.analyze(self.db, 1, path, self.fail)["computed"], 0
            )
            self.db.execute("UPDATE paper_abstracts SET abstract='Changed abstract'")
            self.assertEqual(relevance.analyze(self.db, 1, path, encode)["computed"], 1)
            self.assertEqual(
                self.db.execute("SELECT count(*) FROM semantic_scores").fetchone()[0], 1
            )
            self.assertEqual(
                self.db.execute("SELECT count(*) FROM research_topics").fetchone()[0], 0
            )

    def test_exact_compaction_and_profile_change(self):
        from unittest.mock import patch
        import numpy as np

        areas = ["reasoning", "retrieval"]
        docs = ["one", "two", "three", "one"]
        refs = [relevance.FOCUS[a] for a in areas] + relevance.BACKGROUND
        rng = np.random.default_rng(17)
        values = {t: rng.normal(size=384).astype("<f4") for t in docs + refs}

        def encode(texts):
            return np.stack([values[t] for t in texts])

        matrix, _ = relevance.vectors(self.db, docs + refs, encode)
        expected = matrix[: len(docs)] @ matrix[len(docs) :].T
        scores, count = relevance.compact_scores(self.db, docs, areas, self.fail)
        self.assertEqual(count, 0)
        np.testing.assert_array_equal(scores[:, :2], expected[:, :2])
        np.testing.assert_array_equal(scores[:, 2], expected[:, 2:].max(axis=1))
        sizes = dict(
            self.db.execute(
                "SELECT length(vector),count(*) FROM semantic_vectors GROUP BY length(vector)"
            )
        )
        self.assertEqual(sizes, {12: 3, 1536: len(refs)})
        cached, count = relevance.compact_scores(self.db, docs[::-1], areas, self.fail)
        np.testing.assert_array_equal(scores[::-1], cached)
        self.assertEqual(count, 0)
        values["new description"] = -values[refs[0]]
        with patch.dict(relevance.FOCUS, reasoning="new description"):
            changed, count = relevance.compact_scores(self.db, docs, areas, encode)
            self.assertEqual(count, 4)
            np.testing.assert_array_equal(changed[:, 0], -scores[:, 0])

    def test_thresholds_and_verification_reapplied(self):
        from unittest.mock import patch
        import numpy as np

        papers = [
            dict(id=1, status="proceedings", abstract="A", possible_duplicate=False)
        ]
        scores = np.array([[0.561, 0.5605, 0.459]], dtype="<f4")

        def decision():
            return next(relevance.decisions(papers, ["agents", "retrieval"], scores))

        self.assertEqual(json.loads(decision()["matches"]), ["agents", "retrieval"])
        with patch.object(relevance, "MIN_SCORE", 0.562):
            self.assertEqual(decision()["decision"], "uncertain")
        papers[0]["possible_duplicate"] = True
        self.assertEqual(decision()["decision"], "hold")
