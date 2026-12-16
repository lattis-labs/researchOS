from unittest import TestCase
from unittest.mock import patch
from scripts import experiment_review as review, inventory
from scripts.local_judge import RUBRIC


class ExperimentTests(TestCase):
    def setUp(self):
        self.db = inventory.connect(":memory:")
        self.addCleanup(self.db.close)
        with self.db:
            self.db.execute("INSERT INTO areas VALUES ('a','A','Testing')")
            self.db.execute(
                "INSERT INTO ideas VALUES ('study','Testing','a','generated','{}')"
            )
            self.db.execute(
                "INSERT INTO discovery_runs(id,start_date,end_date,mode,status) VALUES (1,'2026-06-15','2026-12-15','replay','complete')"
            )
            self.db.execute(
                "INSERT INTO novelty_reviews(idea_id,run_id,gap_id,status,matches,prior_url) VALUES ('study',1,'g','overlap','[]','https://example.org')"
            )
            for i, role in enumerate(["method", "uncertainty"], 1):
                self.db.execute(
                    """INSERT INTO discovery_papers
                (id,run_id,title,url,venue,published,date_kind,status)
                VALUES (?,1,'test',?,'ACL','2026-07','month','proceedings')""",
                    (i, f"https://example.org/{i}"),
                )
                self.db.execute(
                    "INSERT INTO paper_abstracts VALUES (?,'A real passage.')", (i,)
                )
                self.db.execute(
                    "INSERT INTO proposal_evidence VALUES ('study',?,?,'real passage')",
                    (i, role),
                )
        self.protocol = dict.fromkeys(review.FIELDS, "Text")
        self.cases = review.prepare(self.db, {"study": self.protocol})
        self.digest = next(iter(self.cases))

    def judges(self, ratings):
        def fake(model, cases):
            yield self.digest, dict(
                model=model,
                critique="Check validity",
                scores=dict(
                    dict.fromkeys(RUBRIC, ratings[model]),
                    clarity=3 if ratings[model] == 4 else 4,
                ),
            )

        with patch.object(review.local_judge, "judge", side_effect=fake):
            review.run_models(self.db, self.cases, list(ratings))

    def test_versioned_approval(self):
        self.judges({"first": 4, "second": 4})
        with self.assertRaises(ValueError):
            review.record(self.db, self.digest, "approve", "A", "Reason")
        review.record(
            self.db, self.digest, "check", "Reviewer", "Checked sources and protocol"
        )
        review.record(
            self.db, self.digest, "approve", "Researcher", "Documented acceptance"
        )
        self.assertEqual(review.assess(self.db, self.digest)["state"], "approved")
        revised = review.prepare(
            self.db, {"study": dict(self.protocol, design="Revised")}
        )
        self.assertEqual(
            review.assess(self.db, next(iter(revised)))["state"], "awaiting judges"
        )
        with self.assertRaises(ValueError):
            review.record(self.db, self.digest, "reject", "B", "Changed")

    def test_disagreement_blocks(self):
        self.judges({"first": 4, "second": 3})
        review.record(
            self.db, self.digest, "check", "Reviewer", "Checked sources and protocol"
        )
        result = review.assess(self.db, self.digest)
        self.assertEqual(result["mean"], 87.5)
        self.assertEqual(result["spread"], 20)
        self.assertEqual(result["state"], "revise")

    def test_bad_scores(self):
        for bad in (5, -1, True, 1.5):
            with self.assertRaises(ValueError):
                review.score(dict(scores=dict.fromkeys(RUBRIC, bad), critique="test"))

    def test_source_change_blocks(self):
        self.db.execute("UPDATE paper_abstracts SET abstract='changed'")
        with self.assertRaises(ValueError):
            review.prepare(self.db, {"study": self.protocol})
