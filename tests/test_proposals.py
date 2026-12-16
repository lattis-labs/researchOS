import json
from pathlib import Path
import tempfile
import unittest

from scripts import inventory, proposals


class ProposalTests(unittest.TestCase):
    def setUp(self):
        self.db = inventory.connect(":memory:")
        self.addCleanup(self.db.close)
        inventory.sync(
            self.db,
            "2026-12-15",
            [],
            dict(
                topics=[dict(id="evaluation", name="Evaluation", description="Test")],
                papers=[],
                ideas=[],
            ),
        )
        with self.db:
            self.db.execute(
                "INSERT INTO discovery_runs(id,start_date,end_date,mode,status) VALUES (1,'2026-06-15','2026-12-15','replay','complete')"
            )
            for n, title, evidence in [
                (1, "Ranking by judges", "Ranking remains unclear."),
                (2, "Measuring constraints", "We propose a judge."),
                (3, "Judge permutation of equivalent constraints", "Related work."),
            ]:
                self.db.execute(
                    """INSERT INTO discovery_papers(id,run_id,title,url,venue,published,date_kind,status)
                 VALUES (?,1,?,?,'ACL','2026-07','month','proceedings')""",
                    (n, title, f"https://example.org/{n}"),
                )
                self.db.execute(
                    "INSERT INTO paper_abstracts VALUES (?,?)", (n, evidence)
                )
            self.db.execute(
                "INSERT INTO gap_candidates VALUES (1,2,'Ranking remains unclear.','Question?')"
            )
            self.db.execute(
                "INSERT INTO extracted_ideas VALUES (2,'method','We propose a judge.')"
            )
        self.queue = proposals.packets(self.db, 1)
        self.draft = json.loads(
            (inventory.REGISTRY / "proposal-pilots.json").read_text()
        )[0]
        self.draft["gap_id"] = next(iter(self.queue))

    def test_idempotent_and_independent_of_reclustering(self):
        for _ in range(2):
            proposals.register(self.db, 1, self.queue, [self.draft])
        self.db.execute("DELETE FROM gap_candidates")
        self.db.execute("DELETE FROM extracted_ideas")
        data = inventory.report(self.db)
        (idea,) = data["ideas"]
        self.assertEqual(len(idea["papers"]), 2)
        self.assertEqual(idea["review"]["matches"][0]["url"], "https://example.org/3")
        self.assertIn(idea["review"]["status"], ["unverified", "overlap"])
        self.assertEqual(data["publications"], [])
        with tempfile.TemporaryDirectory() as folder:
            inventory.export(data, Path(folder))
            html = (Path(folder) / "idea-study-judge-permutation.html").read_text()
            self.assertIn("https://example.org/2", html)
            self.assertIn("Ranking remains unclear.", html)

    def test_batch_rollback(self):
        for change in [
            dict(gap_id="missing"),
            dict(metric=""),
            dict(prior_url="javascript:bad"),
            dict(title="Ranking by judges"),
        ]:
            with self.assertRaises(ValueError):
                proposals.register(
                    self.db,
                    1,
                    self.queue,
                    [self.draft, dict(self.draft, slug="other", **change)],
                )
            self.assertEqual(
                self.db.execute("SELECT count(*) FROM ideas").fetchone()[0], 0
            )

    def test_changed_evidence(self):
        self.db.execute("UPDATE gap_candidates SET evidence='fabricated'")
        with self.assertRaises(ValueError):
            proposals.packets(self.db, 1)
