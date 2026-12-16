from datetime import date
from pathlib import Path
import sqlite3
import tempfile
import unittest

from scripts import inventory


class InventoryTests(unittest.TestCase):
    def setUp(self):
        self.db = inventory.connect(":memory:")
        self.addCleanup(self.db.close)
        self.seeds = dict(
            topics=[dict(id=k, name=k, description=k) for k in ("a", "b")],
            papers=[],
            ideas=[],
        )
        self.papers = [
            dict(
                id=str(i),
                title=str(i),
                venue="Conference",
                kind="Proceedings",
                date=d,
                topics=["a", "b"],
                url=f"https://example.org/{i}",
            )
            for i, d in enumerate(
                ["2024-02-28", "2024-02-29", "2024-08-31", "2024-09-01"]
            )
        ]
        inventory.sync(self.db, "2024-08-31", self.papers, self.seeds)

    def test_inclusive_window_and_distinct_counts(self):
        data = inventory.report(self.db)
        self.assertEqual(data["start"], "2024-02-29")
        self.assertEqual([a["publications"] for a in data["areas"]], [2, 2])
        self.assertEqual([p["id"] for p in data["publications"]], ["2", "1"])
        self.assertEqual(
            inventory.report(self.db, date(2025, 1, 1))["start"], "2024-07-01"
        )

    def test_idempotent_refresh_preserves_proposal_and_archives_removed_sources(self):
        with self.db:
            inventory.save_idea(
                self.db,
                dict(
                    id="local-test",
                    topic="a",
                    papers=["1", "2"],
                    title="<script>",
                    hypothesis="Test",
                ),
                "generated",
            )
        for _ in range(2):
            inventory.sync(self.db, "2024-08-31", self.papers[2:], self.seeds)
        data = inventory.report(self.db)
        self.assertEqual(len(data["ideas"]), 1)
        self.assertEqual([p["active"] for p in data["ideas"][0]["papers"]], [0, 1])
        with tempfile.TemporaryDirectory() as folder:
            inventory.export(data, Path(folder))
            page = (Path(folder) / "idea-local-test.html").read_text()
            self.assertIn("&lt;script&gt;", page)
            self.assertIn("(archived)", page)

    def test_bad_reference_rolls_back_snapshot(self):
        before = inventory.report(self.db)
        self.seeds["ideas"] = [
            dict(id="invalid", topic="missing", papers=["1"], title="Test")
        ]
        with self.assertRaises(sqlite3.IntegrityError):
            inventory.sync(self.db, "2025-01-01", self.papers[1:], self.seeds)
        self.assertEqual(inventory.report(self.db), before)

    def test_editorial_links_survive_catalog_filter(self):
        inventory.sync(self.db, *inventory.load())
        data = inventory.report(self.db)
        ideas = {i["id"]: i for i in data["ideas"]}
        self.assertEqual(
            {p["id"] for p in ideas["diversity"]["papers"]},
            {"forever", "slora", "psrsp"},
        )
        self.assertEqual(ideas["sdft-blind"]["papers"][0]["id"], "oa-W7125915072")
        self.assertIn("reasoning", ideas["method-mard"]["area_ids"])
        with tempfile.TemporaryDirectory() as folder:
            inventory.export(data, Path(folder))
            self.assertEqual(len(list(Path(folder).glob("idea-*.html"))), len(ideas))
