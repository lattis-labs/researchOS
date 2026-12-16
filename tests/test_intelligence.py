from importlib.util import find_spec
from pathlib import Path
import tempfile
import unittest

from scripts import intelligence, inventory
from scripts.export_workflow import official_record


class DiscoveryExportTests(unittest.TestCase):
    def test_abstract_match_still_requires_verified_proceedings(self):
        key = "2026.acl-long.123"
        url = f"https://aclanthology.org/{key}/"
        source = dict(source="acl", url=url, external_id=key, doi="10.18653/v1/"+key)
        paper = dict(title="Process reward models", venue="ACL 2026 · Long papers",
                     status="proceedings", possible_duplicate=False, url=url, sources=[source])
        abstract = "We investigate reward models for large language models."
        self.assertTrue(official_record(paper, abstract))
        self.assertFalse(official_record(paper, "An unrelated abstract."))
        self.assertFalse(official_record(dict(paper, possible_duplicate=True), abstract))
        self.assertFalse(official_record(dict(paper, status="preprint"), abstract))
        self.assertFalse(official_record(dict(paper, sources=[dict(source, doi="")]), abstract))


class TrendTests(unittest.TestCase):
    def test_venue_separation_and_month_precision(self):
        papers = [
            dict(conference=v, published=d, cluster=c)
            for v, d, c in [
                ("ACL", "2026-07", 1),
                ("ICML", "2026-10", 1),
                ("ACL", "2026-09", 1),
            ]
        ]
        result = intelligence.trends(papers, "2026-06-15", "2026-12-15")
        self.assertFalse(result["changes"])
        self.assertEqual(result["coverage"]["ACL"], [1, 0])
        papers.extend(
            [dict(conference="ACL", published="2026-10", cluster=c) for c in (1, 2)]
        )
        changes = intelligence.trends(papers, "2026-06-15", "2026-12-15")["changes"]
        self.assertEqual([r["points"] for r in changes], [-50, 50])


@unittest.skipUnless(
    find_spec("sklearn"), "Install scripts/requirements-intelligence.txt"
)
class AnalysisTests(unittest.TestCase):
    def setUp(self):
        self.db = inventory.connect(":memory:")
        self.addCleanup(self.db.close)
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.out = Path(tmp.name)
        with self.db:
            self.db.execute(
                """INSERT INTO discovery_runs(id,start_date,end_date,mode,status)
              VALUES(1,'2026-06-15','2026-12-15','replay','partial')"""
            )
            for i, title in enumerate(
                [
                    "Cultural alignment across languages",
                    "Testing cultural alignment across languages",
                    "Efficient inference token routing </script>",
                    "Speculative decoding and token pruning",
                    "Duplicate",
                    "Preprint",
                ],
                1,
            ):
                self.db.execute(
                    """INSERT INTO discovery_papers
                (id,run_id,title,url,venue,published,date_kind,status,possible_duplicate)
                VALUES (?,1,?,?,'ACL','2026-07','month',?,?)""",
                    (
                        i,
                        title,
                        f"https://example.org/{i}",
                        "preprint" if i == 6 else "proceedings",
                        int(i == 5),
                    ),
                )
            self.db.executemany(
                "INSERT INTO paper_abstracts VALUES (?,?)",
                [
                    (1, "Cultural alignment across languages remains unclear."),
                    (
                        2,
                        "We propose a new test for cultural alignment across languages.",
                    ),
                ],
            )

    def test_evidence_and_repeatability(self):
        for _ in range(2):
            result = intelligence.analyze(self.db, 1, self.out, 2)
            self.assertEqual(len(result["papers"]), 4)
            self.assertEqual(
                self.db.execute("SELECT count(*) FROM paper_embeddings").fetchone()[0],
                4,
            )
            self.assertEqual(
                self.db.execute("SELECT count(*) FROM extracted_ideas").fetchone()[0], 1
            )
            row = self.db.execute("SELECT * FROM gap_candidates").fetchone()
            self.assertEqual((row["paper_id"], row["related_id"]), (1, 2))
            self.assertIn(
                row["evidence"],
                self.db.execute(
                    "SELECT abstract FROM paper_abstracts WHERE paper_id=1"
                ).fetchone()[0],
            )
            self.assertNotIn(
                "routing </script>", (self.out / "intelligence.html").read_text()
            )
        with self.db:
            self.db.execute("DELETE FROM paper_abstracts WHERE paper_id=2")
        intelligence.analyze(self.db, 1, self.out, 2)
        self.assertFalse(self.db.execute("SELECT * FROM gap_candidates").fetchall())
        self.assertFalse(self.db.execute("PRAGMA foreign_key_check").fetchall())

    def test_invalid_run_and_cluster_count(self):
        for run, k in [(2, 1), (1, 0), (1, 8)]:
            with self.assertRaises(ValueError):
                intelligence.analyze(self.db, run, self.out, k)
