import json
import unittest
from pathlib import Path

from scripts.research_areas import research_areas
from scripts.published_library import astar_venue, eligible, select_astar, select_library

ROOT = Path(__file__).resolve().parents[1]


class PublishedLibraryTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.evidence = json.loads((ROOT / "registry/publications.json").read_text())["works"]
        cls.raw = json.loads((ROOT / "registry/openalex.json").read_text())["papers"]
        cls.rows = select_astar(cls.raw, cls.evidence)

    def test_conference_and_proceedings_must_agree(self):
        p = next(p for p in self.raw if p["id"] == "oa-W7125915072")
        r = self.evidence[p["id"][3:]]
        self.assertEqual(astar_venue(p, r), "ICML")
        self.assertIsNone(astar_venue(p, None))
        self.assertIsNone(astar_venue(p, dict(r, retracted=True)))
        self.assertIsNone(astar_venue(dict(p, title="Weather forecasting"), r))
        self.assertIsNone(astar_venue(p, dict(r, venue="International Conference on Learning Representations")))
        for url in ("https://doi.org/10.18653/v1/2026.acl-demo.1",
                    "https://doi.org/10.18653/v1/2026.findings-acl.1"):
            acl = dict(r, url=url, venue="Proceedings of the conference - Association for Computational Linguistics. Meeting")
            self.assertIsNone(astar_venue(dict(p, url=url), acl))

    def test_generated_catalog(self):
        script = (ROOT / "apps/researchos-web/lab-data.js").read_text()
        generated = json.loads(script.split("window.RS.papers = ")[1].split(";\n")[0])
        self.assertEqual(generated, self.rows)
        self.assertEqual(len({t for p in generated for t in p["topics"]}), 10)
        for p in generated:
            self.assertIn(p["kind"], {"Journal", "Proceedings"})
            self.assertNotRegex((p["venue"] + p["url"]).lower(), "arxiv|techrxiv|preprint|ssrn|qeios")
            self.assertTrue(all(p["leaders"][t] for t in p["topics"]))

    def test_recent_search_coverage(self):
        script = (ROOT / "apps/researchos-web/lab-data.js").read_text()
        recent = json.loads(script.split("window.RS.recent = ")[1].split(";\n")[0])
        expected = {p["id"]: research_areas(p["title"]) for p in self.raw
                    if p["date"][:4] in {"2025", "2026"} and p["topics"]
                    and research_areas(p["title"]) and astar_venue(p, self.evidence.get(p["id"][3:]))}
        self.assertEqual(len(recent), len(expected))
        self.assertEqual({p["id"]: p["topics"] for p in recent}, expected)
        self.assertTrue(any(not p["leaders"] for p in recent))
        self.assertTrue(all(p["authors"] for p in recent))

    def test_all_published_area_coverage(self):
        script = (ROOT / "apps/researchos-web/lab-data.js").read_text()
        visible = {p["id"]: p for group in ("papers", "recent", "archive")
                   for p in json.loads(script.split(f"window.RS.{group} = ")[1].split(";\n")[0])}
        expected = {p["id"]: research_areas(p["title"]) for p in self.raw
                    if p["topics"] and research_areas(p["title"]) and astar_venue(p, self.evidence.get(p["id"][3:]))}
        self.assertEqual({k: p["topics"] for k, p in visible.items()}, expected)
        sdft = visible["oa-W7125915072"]
        self.assertIn("Self-distillation", sdft["methods"])
        self.assertTrue({"continual-learning", "distillation"} <= set(sdft["topics"]))
        self.assertEqual(sdft["url"], "https://proceedings.mlr.press/v306/shenfeld26a.html")
        self.assertNotIn("oa-W7224536374", visible)
        self.assertNotIn("oa-W2560647685", visible)
        self.assertFalse(any("10.48550" in p["url"] for p in visible.values()))

    def test_original_library_keeps_every_published_record(self):
        script = (ROOT / "apps/researchos-web/lab-data.js").read_text()
        def ids(group):
            rows = json.loads(script.split(f"window.RS.{group} = ")[1].split(";\n")[0])
            return {p["id"] for p in rows}
        default = ids("papers") | ids("recent") | ids("archive")
        extra = ids("originalOnly")
        expected = {p["id"] for p in select_library(self.raw, self.evidence, all_published=True)}
        self.assertFalse(default & extra)
        self.assertEqual(default | extra, expected)
        self.assertIn("oa-W7224536374", extra)
        self.assertIn("oa-W2560647685", extra)
        for title in ("Gradient Episodic Memory for Continual Learning", "MiniLM:"):
            p = next(p for p in self.raw if p["title"].startswith(title))
            self.assertIn(p["id"], default)

    def test_openreview_requires_verified_venue(self):
        p = next(p for p in self.raw if p["url"].startswith("https://openreview.net/forum?")
                 and p["id"][3:] in self.evidence and p["kind"] == "Indexed work")
        r = self.evidence[p["id"][3:]]
        self.assertTrue(eligible(p, r))
        self.assertFalse(eligible(p, dict(r, venue="Unverified workshop")))
        self.assertFalse(eligible(p, dict(r, isPublished=False)))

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
