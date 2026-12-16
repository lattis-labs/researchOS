import importlib.util
import json
import sqlite3
import tempfile
import unittest
from unittest.mock import patch
from pathlib import Path

from scripts.build_discovery import venue

server_file = Path(__file__).resolve().parents[1]/"apps/researchos-server/server.py"
spec = importlib.util.spec_from_file_location("discovery_server", server_file)
server = importlib.util.module_from_spec(spec)
spec.loader.exec_module(server)
api = server.discovery_api


class DiscoveryFlow(unittest.TestCase):
    def test_tracks_and_publication_links(self):
        p = dict(source="acl", key="2025.acl-long.1", doi="10.18653/v1/2025.acl-long.1",
                 url="https://aclanthology.org/2025.acl-long.1/")
        self.assertEqual(venue(p), "ACL")
        self.assertIsNone(venue(dict(p, url="https://example.org/")))
        self.assertIsNone(venue(dict(p, key="2025.findings-acl.1")))

    def test_abstract_match_does_not_change_trend_classification(self):
        with tempfile.TemporaryDirectory() as tmp, sqlite3.connect(":memory:") as db:
            db.execute("CREATE TABLE papers(summary,body)")
            p = dict(classified=["retrieval"], topics=["retrieval"], url="https://example.org", doi="")
            body = dict(abstract="We use self-distillation in continual learning.")
            db.execute("INSERT INTO papers VALUES(?,?)", (json.dumps(p),json.dumps(body)))
            row = api.catalog(db,Path(tmp))[0]
            self.assertIn("continual-learning", row["topics"])
            self.assertEqual(row["classified"], ["retrieval"])
            self.assertNotIn("citations", row)

    def test_source_and_inference_remain_distinct(self):
        p = dict(id="one", title="Efficient decoding", topics=["efficiency"], url="https://example.org",
                 abstract="We develop a new decoding strategy.", evidence={}, full=False)
        with sqlite3.connect(":memory:") as db:
            db.execute("CREATE TABLE papers(id,summary,body)")
            api.analyze(db,p,"efficiency")
        self.assertEqual(p["evidence"]["method"]["text"],p["abstract"])
        self.assertNotIn("limitations", p["evidence"])
        self.assertEqual(p["screened"],0)
        self.assertIn("12 evaluations",p["proposal"]["budget"])

    def test_no_proposal_from_metadata_alone(self):
        p = dict(title="Inference", topics=["efficiency"], url="https://example.org",
                 abstract="", evidence={}, full=False)
        api.analyze(None,p,"efficiency")
        self.assertNotIn("proposal",p)



class LiteratureComparison(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.execute("CREATE TABLE papers(id,summary,body)")
        self.records = []
        for key in ("left", "right"):
            row = dict(id=key, url="https://example.org/"+key, title=key+" self-distillation",
                       venue="ICML", pdf="https://example.org/"+key+".pdf", topics=["continual-learning"],
                       abstract="Self-distillation reduces forgetting.",
                       evidence={"method": {"text": "We distill a model."},
                                 "findings": {"text": "We report GSM8K accuracy."}})
            self.records.append(row)
        self.records[0]["evidence"]["limitations"] = dict(page=4, text="Forgetting remains.")

    def report(self):
        return server.synthesis.build(self.db, self.records)

    def test_control_requires_page_method_and_topic(self):
        first, second = self.records
        report = self.report()
        self.assertEqual(report["questions"][0]["keys"], ["left", "right"])
        self.assertEqual(report["pairs"][0]["shared"], dict(benchmarks=["GSM8K"], metrics=["accuracy"]))
        second["topics"] = []
        self.assertFalse(self.report()["questions"])
        second["topics"] = first["topics"]
        del first["evidence"]["limitations"]["page"]
        self.assertFalse(self.report()["questions"])

    def test_prior_work_and_source_overlap(self):
        for key in ("other", "left"):
            self.db.execute("INSERT INTO papers VALUES(?,?,?)", (key,
                json.dumps(dict(title="Self-distillation", url="https://example.org/")),
                json.dumps(dict(abstract="We reverse the task order."))))
            result = self.report()["questions"][0]
            self.assertEqual(result["blocked"], key == "left")
            self.assertEqual(result["prior"][0]["passage"], "We reverse the task order.")

    def test_snapshot_and_selection_validation(self):
        with tempfile.TemporaryDirectory() as tmp:
            store = server.Workspace(Path(tmp)/"projects.db")
            for ids in ([], ["left"], ["left", "left"], list(map(str, range(16)))):
                with self.assertRaises(ValueError):
                    store.request("synthesize", dict(ids=ids))
            key = server.synthesis.save(store.path, self.report())
            self.assertEqual(key, server.synthesis.save(store.path, self.report()))
            self.assertEqual(len(store.request("syntheses", {})), 1)
            self.records[0]["title"] = "Changed"
            self.assertNotEqual(store.request("syntheses", key)["papers"][0]["title"], "Changed")

    def test_background_research_saved_for_human_review(self):
        run = server.research_run
        report = self.report()
        with tempfile.TemporaryDirectory() as tmp, \
                patch.object(api, "request", side_effect=[{}, ValueError("missing")]), \
                patch.object(api, "compare_papers", return_value=report), \
                patch.object(run, "search", side_effect=lambda source, query:
                             dict(source=source, hits=[], available=False)), \
                patch.object(run.subprocess, "run") as model:
            model.return_value.stdout = json.dumps([
                "Hypothesis: The first method will retain more accuracy.\n"
                "Objection: The training budgets may differ."
            ])
            store = server.Workspace(Path(tmp)/"projects.db")
            key = store.request("run-research", dict(ids=["left", "right"], scope="Retention"))
            with self.assertRaises(ValueError):
                store.request("run-research", dict(ids=["left", "left"]))
            self.assertTrue(store.runs.lock.acquire(timeout=5))
            store.runs.lock.release()
            reopened = server.Workspace(store.path)
            job, = reopened.request("research-jobs", key)
            self.assertEqual(job["state"], "complete")
            saved = reopened.request("syntheses", dict(id=job["report"]))
            self.assertEqual(saved["run"], job["spec"])
            self.assertIn("Paper 2", saved["warnings"][0])
            q, = saved["questions"]
            self.assertEqual(q["revision"], run.REVISION)
            self.assertEqual(len(q["external"]), 3)
            self.assertFalse(any(hit["available"] for hit in q["external"]))
            self.assertFalse(reopened.request("state", {})["idea-drafts"])

    def test_unusable_model_response_preserves_rule_based_question(self):
        run = server.research_run
        report = dict(self.report(), warnings=[])
        candidates = run.rank(report)
        original = candidates[0]["hypothesis"]
        with patch.object(run.subprocess, "run") as model:
            model.return_value.stdout = "[null]"
            run.generate(report, candidates)
        self.assertTrue(report["warnings"])
        self.assertEqual(candidates[0]["hypothesis"], original)
        self.assertNotIn("model", candidates[0])
        with patch.object(run.subprocess, "run", side_effect=run.subprocess.TimeoutExpired("model", 360)):
            run.generate(report, candidates)
        self.assertIn("timed out after 360 seconds", report["warnings"][-1])
        self.assertEqual(candidates[0]["hypothesis"], original)

    def test_interrupted_research_can_be_retried(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(server.research_run.threading, "Thread"):
            store = server.Workspace(Path(tmp)/"projects.db")
            spec = dict(ids=["left", "right"])
            key = store.request("run-research", spec)
            with self.assertRaisesRegex(ValueError, "already running"):
                store.request("run-research", spec)
            reopened = server.Workspace(store.path)
            job, = reopened.request("research-jobs", key)
            self.assertEqual(job["state"], "interrupted")
            self.assertNotEqual(key, reopened.request("run-research", job["spec"]))
