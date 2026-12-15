import json
import unittest
from pathlib import Path


class ModelCatalogTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        source = (Path(__file__).resolve().parents[1] / "apps/researchos-web/model-data.js").read_text()
        cls.groups = json.loads(source.split("window.RS.catalog = ")[1].strip().rstrip(";"))["groups"]

    def test_grouping_and_routes(self):
        for lab in ("alibaba", "google", "openai"):
            self.assertTrue(self.groups[lab])
        for models in self.groups.values():
            self.assertEqual(len(models), len({m["id"].lower() for m in models}))
            for m in models:
                routes = m.get("routes", [])
                prices = [r["input_price"] for r in routes if r["input_price"] is not None]
                self.assertEqual(prices, sorted(prices))
                self.assertTrue(m.get("repo") or m.get("docs") or routes)

    def test_parameter_provenance(self):
        models = {m["id"]: m for m in self.groups["openai"]}
        oss = models["gpt-oss-120b"]
        self.assertTrue(oss["repo"] and oss["docs"] and oss["spec"])
        self.assertIn("2508.10925", oss["papers"])
        self.assertEqual(oss["active"], 5100000000)
        self.assertGreater(oss["total"], oss["active"])
        for m in self.groups["google"]:
            if m["id"].startswith("gemini-"):
                self.assertFalse(m.get("total") or m.get("nominal"))
