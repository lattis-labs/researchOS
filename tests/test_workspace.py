import importlib.util
import tempfile
import unittest
from pathlib import Path

path = Path(__file__).resolve().parents[1] / "apps/researchos-server/server.py"
spec = importlib.util.spec_from_file_location("project_server", path)
server = importlib.util.module_from_spec(spec)
spec.loader.exec_module(server)


class WorkspaceTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "workspace.db"
        self.db = server.Workspace(self.path)
        self.draft = dict(id="d", updated=11, title="Draft", keys=["oa-A"])
        self.plan = dict(id="p", updated=12, title="Test", ideaId="d", draftVersion=11,
                         paperIds=["oa-A"], results="Observed")
        self.data = {"format": "researchos-1", "idea-drafts": [self.draft], "experiments": [self.plan],
                     "pilots": [dict(id="d", updated=11, version=11, base=20, trial=30, before=51, after=50)],
                     "logs": [dict(id="log", key="log", plan="p", updated=14, kind="GPU", text="csv")]}

    def test_restart_and_idempotent_import(self):
        result = self.db.request("import", self.data)
        self.assertEqual(len({items[0]["projectId"] for items in result.values()}), 1)
        fresh = server.Workspace(self.path)
        self.assertEqual(fresh.request("state", {}), result)
        self.assertEqual(fresh.request("import", self.data), result)

    def test_atomic_import(self):
        self.data["logs"][0]["plan"] = "missing"
        with self.assertRaises(ValueError):
            self.db.request("import", self.data)
        self.assertFalse(any(self.db.request("state", {}).values()))

    def test_recovery_preserves_newer_revisions(self):
        state = self.db.request("import", self.data)
        ref = dict(kind="idea-drafts", id="d")
        edit = dict(kind="idea-drafts", row=dict(self.draft, title="Revision"), version=11)
        changed = self.db.request("save", edit)["idea-drafts"][0]
        with self.assertRaises(server.Conflict):
            self.db.request("save", edit)
        restored = self.db.request("restore", dict(ref, revision=11, version=changed["updated"]))
        self.assertEqual(restored["idea-drafts"][0]["title"], "Draft")
        self.assertEqual(restored["experiments"], state["experiments"])
        history = self.db.request("history", ref)
        self.assertEqual([row["title"] for row in history], ["Draft", "Revision", "Draft"])
        self.assertEqual(len({row["updated"] for row in history}), 3)

    def test_conflict_does_not_replace_existing_project(self):
        state = self.db.request("import", self.data)
        self.data["idea-drafts"].insert(0, dict(self.draft, id="new"))
        self.plan["title"] = "Conflict"
        with self.assertRaises(server.Conflict):
            self.db.request("import", self.data)
        self.assertEqual(self.db.request("state", {}), state)

    def test_stale_parent_rejected(self):
        self.db.request("import", self.data)
        with self.assertRaises(server.Conflict):
            self.db.request("save", dict(kind="experiments", version=None,
                                         row=dict(self.plan, id="new", draftVersion=10)))


    def inventory(self):
        inventory = self.path.parent / "inventory.db"
        with server.closing(server.sqlite3.connect(inventory)) as db:
            db.executescript("""
                CREATE TABLE discovery_runs(id, end_date, status);
                CREATE TABLE areas(id, name, description);
                CREATE TABLE discovery_papers(id, title, url, venue, catalog_id, run_id, possible_duplicate, status);
                CREATE TABLE paper_abstracts(paper_id, abstract);
                CREATE TABLE research_topics(paper_id, area_id);
                INSERT INTO discovery_runs VALUES(7,'2026-04-01','complete');
                INSERT INTO areas VALUES('distillation','Distillation','Teacher and student models');
                INSERT INTO discovery_papers VALUES(1,'Distillation with labels','https://example.org/a','ACL','oa-A',7,0,'proceedings');
                INSERT INTO discovery_papers VALUES(2,'Distillation with noisy labels','https://example.org/b','ACL',NULL,7,0,'proceedings');
                INSERT INTO research_topics VALUES(1,'distillation'),(2,'distillation');
                INSERT INTO paper_abstracts VALUES(1,'We propose a label test. Results depend on labels.'),(2,'We develop another test.');
            """)
        self.db.inventory = inventory

    def test_project_review_records_evidence_and_preserves_history(self):
        self.inventory()
        row = self.db.request("import", self.data)["idea-drafts"][0]
        request = dict(project=row["projectId"], kind="idea-drafts", id="d", version=11)
        result = self.db.request("run-review", request)[0]
        self.assertEqual([e["agent"] for e in result["events"]], ["scout", "topics", "gaps", "scientist", "critic"])
        scout, _, gaps, scientist, critic = [e["payload"] for e in result["events"]]
        self.assertFalse(scout["fixture"])
        self.assertEqual(len(scout["papers"]), 2)
        self.assertIn(gaps["gaps"][0]["evidence"][0]["passage"], scout["papers"][0]["abstract"])
        self.assertEqual(scientist["idea"]["idea_id"], "d")
        self.assertFalse(critic["gates"]["novelty"])
        self.assertEqual(critic["verdict"], "revise")
        self.assertEqual(server.Workspace(self.path).request("reviews", request), [result])
        self.assertEqual(self.db.request("reviews", dict(project="other")), [])
        self.db.request("save", dict(kind="idea-drafts", row=self.draft, version=11))
        with self.assertRaises(ValueError):
            self.db.request("run-review", request)

    def test_review_preserves_chosen_gap_and_protocol(self):
        self.inventory()
        self.draft.update(gapId="chosen-gap", question="Does task order matter?",
                          hypothesis="Order affects retention.", test="Reverse the sequence.")
        row = self.db.request("import", self.data)["idea-drafts"][0]
        request = dict(project=row["projectId"], kind="idea-drafts", id="d", version=11)
        result = self.db.request("run-review", request)[0]
        data = {e["agent"]: e["payload"] for e in result["events"]}
        self.assertEqual(data["gaps"]["gaps"][0]["question"], self.draft["question"])
        idea = data["scientist"]["idea"]
        self.assertEqual(idea["gap_id"], "chosen-gap")
        self.assertEqual(idea["method"], self.draft["test"])
        self.assertEqual(idea["hypothesis"], self.draft["hypothesis"])
        self.assertFalse(data["critic"]["gates"]["falsifiability"])

    def test_missing_abstract_stops_review_before_ideation(self):
        self.inventory()
        self.draft["keys"] = ["oa-unavailable"]
        row = self.db.request("import", self.data)["idea-drafts"][0]
        result = self.db.request("run-review", dict(project=row["projectId"], kind="idea-drafts", id="d", version=11))[0]
        self.assertEqual(result["run"]["state"], "blocked")
        self.assertEqual(len(result["events"]), 1)
        self.assertIn("oa-unavailable", result["events"][0]["payload"]["message"])

