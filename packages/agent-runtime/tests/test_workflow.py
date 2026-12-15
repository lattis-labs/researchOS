import unittest
from pathlib import Path
from researchos.store import Store
from researchos.agents import JsonFileSource, FixtureBackend
from researchos.orchestrator import Orchestrator
from researchos.contracts import State, ValidationError

FIXTURE = Path(__file__).resolve().parents[1] / "fixtures" / "papers.json"

class BadEvidence(FixtureBackend):
    def generate(self, role, instruction, context):
        output = super().generate(role,instruction,context)
        if role == "gaps":
            output["gaps"][0]["evidence"][0]["passage"] = "Invented evidence"
        return output

class AlwaysRevise(FixtureBackend):
    def generate(self, role, instruction, context):
        output = super().generate(role,instruction,context)
        if role == "critic": output["verdict"] = "revise"
        return output

class FalseAdvance(FixtureBackend):
    def generate(self, role, instruction, context):
        output = super().generate(role,instruction,context)
        if role == "critic": output["verdict"] = "advance"
        return output

class TestWorkflow(unittest.TestCase):
    def setUp(self):
        self.store = Store(":memory:")
        self.source = JsonFileSource(FIXTURE)
    def test_revision_then_reject_and_idempotent_terminal(self):
        rid = self.store.create()
        orch = Orchestrator(self.store,self.source,FixtureBackend())
        self.assertEqual(orch.execute(rid),State.REJECTED)
        e = self.store.events(rid)
        self.assertEqual([x["agent"] for x in e],["scout","topics","gaps","scientist","critic","scientist","critic"])
        self.assertEqual(self.store.run(rid)["revision"],1)
        self.assertEqual(orch.execute(rid),State.REJECTED)
        self.assertEqual(len(self.store.events(rid)), len(e))
        with self.assertRaises(ValidationError): orch.approve(rid,"person","reason")
    def test_invalid_evidence_blocks(self):
        rid = self.store.create()
        orch = Orchestrator(self.store,self.source,BadEvidence())
        self.assertEqual(orch.execute(rid),State.BLOCKED)
        self.assertIn("Quoted evidence",self.store.events(rid)[-1]["payload"]["message"])
    def test_max_revisions(self):
        rid = self.store.create()
        orch = Orchestrator(self.store,self.source,AlwaysRevise(),max_revisions=2)
        self.assertEqual(orch.execute(rid),State.BLOCKED)
        self.assertEqual(self.store.run(rid)["revision"],2)
    def test_failed_gate_cannot_advance(self):
        rid = self.store.create()
        orch = Orchestrator(self.store,self.source,FalseAdvance())
        self.assertEqual(orch.execute(rid),State.BLOCKED)
        self.assertIn("failed gate",self.store.events(rid)[-1]["payload"]["message"])
    def test_fixture_cannot_be_used_as_live_source(self):
        rid = self.store.create(fixture=False)
        orch = Orchestrator(self.store,self.source,FixtureBackend())
        self.assertEqual(orch.execute(rid),State.BLOCKED)
    def test_resume_after_stage(self):
        rid = self.store.create()
        orch = Orchestrator(self.store,self.source,FixtureBackend())
        self.assertEqual(orch.step(rid),State.TOPICS)
        self.assertEqual(orch.execute(rid),State.REJECTED)
        self.assertEqual(sum(e["agent"]=="scout" for e in self.store.events(rid)),1)

if __name__ == "__main__":
    unittest.main()
