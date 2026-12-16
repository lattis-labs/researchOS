import json
import unittest

from scripts.sync_paper_details import WEB, details


class PaperDetailsTests(unittest.TestCase):
    def test_coverage(self):
        catalog = (WEB / "lab-data.js").read_text()
        ids = {p["id"] for key in ("papers", "recent", "archive", "originalOnly")
               for p in json.loads(catalog.split(f"window.RS.{key} = ")[1].split(";\n")[0])}
        data = json.loads((WEB / "paper-details.js").read_text().split("window.RS.paperDetails = ")[1].strip()[:-1])
        self.assertEqual(set(data), ids)
        for info in data.values():
            if "pdf" in info:
                self.assertTrue(info["pdf"].startswith("https://"))
            self.assertLessEqual(len(info.get("excerpt", "")), 623)

    def test_doi_and_open_access(self):
        paper = {"url": "https://doi.org/10.1000/example", "authors": "A. Author"}
        record = {"doi": paper["url"], "abstract_inverted_index": None,
                  "best_oa_location": {"is_oa": True, "pdf_url": "https://arxiv.org/pdf/example"}}
        self.assertEqual(details(paper, record)["version"], "preprint")
        self.assertFalse(details(paper, dict(record, doi="other")))
        record["best_oa_location"]["is_oa"] = False
        self.assertNotIn("pdf", details(paper, record))

    def test_abstract_order(self):
        paper = {"url": "https://doi.org/10.1000/example", "authors": "A. Author"}
        record = {"doi": paper["url"], "best_oa_location": None,
                  "abstract_inverted_index": {"last": [25], "first": [0], "middle": list(range(1,25))}}
        self.assertEqual(details(paper, record)["excerpt"], "first " + "middle " * 24 + "last")
