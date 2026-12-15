import json
import unittest
from datetime import date
from pathlib import Path

from scripts.scan_acl import catalog, normalized

ROOT = Path(__file__).resolve().parents[1]


class LibraryTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.snapshot = json.loads((ROOT / "registry/openalex.json").read_text(encoding="utf8"))
        cls.papers = cls.snapshot["papers"]

    def test_institution_coverage(self):
        for lab in json.loads((ROOT / "registry/labs.json").read_text(encoding="utf8")):
            self.assertGreaterEqual(sum(lab["id"] in p["sourceIds"] for p in self.papers), 20, lab["id"])

    def test_rankable_topics(self):
        topics = {t for p in self.papers for t in p["topics"]}
        self.assertEqual(len(topics), 10)
        for topic in topics:
            for survey in (True, False):
                matches = [p for p in self.papers if topic in p["topics"] and p["survey"] is survey]
                self.assertGreaterEqual(len(matches), 20, (topic, survey))

    def test_metadata(self):
        for p in self.papers:
            self.assertTrue(p["title"] and p["authors"])
            self.assertIsInstance(p["citations"], int)
            self.assertGreaterEqual(p["citations"], 0)
            self.assertLessEqual(date.fromisoformat(p["date"]), date.fromisoformat(self.snapshot["asOf"]))
            self.assertEqual(p["evidenceUrl"], "https://openalex.org/" + p["id"][3:])

    def test_unique_works(self):
        rows = catalog()
        for field in ("id", "url", "title"):
            values = [normalized(p[field]) if field == "title" else p[field].rstrip("/") for p in rows]
            self.assertEqual(len(set(values)), len(values), field)
