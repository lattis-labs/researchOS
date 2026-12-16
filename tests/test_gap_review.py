from importlib.util import find_spec
import unittest

from scripts import gap_review as gaps


@unittest.skipUnless(find_spec("numpy"), "Install the relevance dependencies")
class GapReviewTests(unittest.TestCase):
    def setUp(self):
        import numpy as np

        self.source = dict(
            id=1,
            sha256="first",
            evidence={"limitations": dict(text="Only English.", selection="rule")},
        )
        self.other = dict(
            id=2,
            sha256="second",
            evidence={"findings": dict(text="Measured on French.", page=4)},
        )
        self.edges = [
            dict(kind="lead", source=1, left="limitations", target=i, tied=False)
            for i in [2, 3]
        ]
        self.vectors = {
            key: np.array([1.0, 0.0])
            for key in [
                (1, "limitations"),
                (2, "method"),
                (2, "findings"),
                (3, "method"),
            ]
        }
        self.review = dict(
            prior_id=2,
            question="Only English.",
            page=4,
            result="Measured on French.",
            source_sha256="first",
            prior_sha256="second",
            reviewer="Reviewer",
            same_question="Generalization to French",
            comparable_conditions="Matched splits and baseline",
            metric_and_result="French accuracy matched baseline",
        )

    def screen(self, reviews):
        return gaps.screen(
            [self.source, self.other, dict(id=3)], self.edges, self.vectors, reviews
        )

    def test_perfect_overlap_never_closes_a_question(self):
        (row,) = self.screen({})
        self.assertEqual(row["status"], "check overlap")
        self.assertEqual(row["novelty"], "unassessed")
        self.assertEqual(row["overlap"], [2])
        self.assertEqual(len(row["prior"]), 2)

    def test_resolution_is_reversible_and_bound_to_versions(self):
        (row,) = self.screen({"1-limitations": self.review})
        self.assertEqual(row["status"], "resolved")
        for change in (
            dict(page=2),
            dict(result="unrelated"),
            dict(reviewer=""),
            dict(source_sha256="old"),
            dict(prior_sha256="old"),
            dict(question="Other question"),
            dict(prior_id=1),
        ):
            with self.assertRaises(ValueError):
                self.screen({"1-limitations": dict(self.review, **change)})
        self.assertEqual(self.screen({})[0]["status"], "check overlap")
