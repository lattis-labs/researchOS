import unittest
from datetime import date

from scripts.scan_acl import catalog, scan

TODAY = date(2026, 12, 14)
PAPER = """<paper id="7"><title>Multi-Agent <fixed-case>LLM</fixed-case> Reasoning</title>
<author><first>Ada</first><last>Test</last><affiliation>Lab</affiliation></author>
<doi>10.18653/v1/2026.acl-long.7</doi></paper>"""


def collection(papers=PAPER):
    return f"""<collection id="2026.acl"><volume id="long" type="proceedings">
    <meta><venue>acl</venue><year>2026</year><month>July</month></meta>
    {papers}</volume></collection>"""


class ACLTests(unittest.TestCase):
    def test_review_roundtrip(self):
        report = scan(collection(PAPER * 2), TODAY, [])
        self.assertEqual(report["counts"], {"known": 1, "candidates": 1})
        paper, = report["candidates"]
        self.assertEqual(paper["title"], "Multi-Agent LLM Reasoning")
        self.assertEqual(paper["authors"], "Ada Test")
        self.assertEqual(paper["topics"], ["agents", "reasoning"])
        self.assertEqual(paper["dateKind"], "proceedings-month")
        self.assertEqual(scan(collection(), TODAY, [paper])["counts"], {"known": 1})

    def test_title_conflict_is_held(self):
        other = {"url": "https://example.org/", "title": "Multi Agent LLM Reasoning!"}
        report = scan(collection(), TODAY, [other])
        self.assertEqual(len(report["conflicts"]), 1)
        self.assertFalse(report["candidates"])

    def test_invalid_doi_and_out_of_scope(self):
        xml = collection(PAPER.replace("long.7", "long.9") + PAPER.replace("LLM", "NLP"))
        self.assertEqual(scan(xml, TODAY, [])["counts"], {"invalidMetadata": 1, "outsideScope": 1})

    def test_window(self):
        for day in (date(2026, 6, 30), date(2027, 1, 1)):
            self.assertEqual(scan(collection(), day, [])["counts"], {"outsideWindow": 1})

    def test_source_validation(self):
        for xml in (collection(""), collection().replace("proceedings", "workshop"),
                    collection().replace("2026.acl", "2025.acl")):
            with self.assertRaises(ValueError):
                scan(xml, TODAY, [])

    def test_existing_catalog(self):
        rows = catalog()
        self.assertTrue({"psrsp", "current-year", "2026.acl-long.1"} <= {p["id"] for p in rows})
