import json
import unittest
from pathlib import Path

from scripts.published_library import eligible, select_library

ROOT = Path(__file__).resolve().parents[1]


class PublishedLibraryTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.evidence = json.loads((ROOT / "registry/publications.json").read_text())["works"]
        cls.raw = json.loads((ROOT / "registry/openalex.json").read_text())["papers"]
        cls.rows = select_library(cls.raw, cls.evidence)

    def test_generated_catalog(self):
        script = (ROOT / "apps/researchos-web/lab-data.js").read_text()
        generated = json.loads(script.split("window.RS.papers = ")[1].split(";\n")[0])
        self.assertEqual(generated, self.rows)
        self.assertEqual(len({t for p in generated for t in p["topics"]}), 10)
        for p in generated:
            self.assertIn(p["kind"], {"Journal", "Proceedings"})
            self.assertNotRegex((p["venue"] + p["url"]).lower(), "arxiv|techrxiv|preprint|ssrn|qeios")
            self.assertTrue(all(p["leaders"][t] for t in p["topics"]))

    def test_fail_closed(self):
        p = next(p for p in self.raw if p["id"] == self.rows[0]["id"])
        r = self.evidence[p["id"][3:]]
        self.assertTrue(eligible(p, r))
        self.assertFalse(eligible(p, None))
        self.assertFalse(eligible(dict(p, kind="Preprint"), r))
        for change in [dict(retracted=True), dict(isPublished=False), dict(version="acceptedVersion"),
                       dict(type="preprint"), dict(source="repository"), dict(venue="TechRxiv"),
                       dict(url="https://doi.org/10.1000/other")]:
            self.assertFalse(eligible(p, dict(r, **change)), change)

    def test_fractional_credit_and_separate_survey_ranking(self):
        records, papers = {}, []
        for i, (authors, count, survey) in enumerate([(["A1", "A2"], 100, False),
                                                     (["A3"], 55, False), (["A4"], 10, True),
                                                     (["A5"], 55, False)]):
            url = f"https://doi.org/10.1000/{i}"
            papers.append(dict(id=f"oa-W{i}", title="Example", kind="Indexed work",
                               topics=["agents"], citations=count, survey=survey, url=url))
            records[f"W{i}"] = dict(url=url, source="journal", type="article", venue="Example",
                                    retracted=False, version="publishedVersion", isPublished=True,
                                    authors={a: a for a in authors})
        result = select_library(papers, records)
        self.assertEqual([p["id"] for p in result], ["oa-W1", "oa-W2", "oa-W3"])
