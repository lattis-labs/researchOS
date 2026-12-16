from hashlib import sha256
import unittest
from scripts.novelty_review import compare


class ExternalReviewTests(unittest.TestCase):
    def setUp(self):
        self.gap = dict(
            id="1-limitations",
            source=1,
            field="limitations",
            status="needs review",
            overlap=[],
            score=4,
        )
        self.paper = dict(
            id=1,
            title="Demo",
            url="https://aclanthology.org/2026.acl-long.1/",
            pdf="https://aclanthology.org/2026.acl-long.1.pdf",
            sha256="one",
            evidence={
                "limitations": dict(text="Only English.", page=2, selection="rule")
            },
        )
        self.entry = dict(
            id=1,
            question_id=self.gap["id"],
            url="https://arxiv.org/abs/1234.12345",
            status="related",
            source_hash="one",
            passage_hash=sha256(b"Only English.").hexdigest(),
            rationale="Other languages remain untested.",
        )

    def test_screen_never_closes_or_reopens(self):
        self.assertEqual(
            compare([self.gap], [self.paper], [self.entry])[0]["state"], "related"
        )
        self.gap["status"] = "resolved"
        self.assertEqual(
            compare([self.gap], [self.paper], [self.entry])[0]["state"], "resolved"
        )

    def test_reject_incomplete_stale_and_self_comparisons(self):
        for entries in [
            [],
            [self.entry, self.entry],
            [dict(self.entry, source_hash="changed")],
            [dict(self.entry, passage_hash="changed")],
            [dict(self.entry, url=self.paper["url"])],
            [dict(self.entry, status="resolved")],
        ]:
            with self.assertRaises(ValueError):
                compare([self.gap], [self.paper], entries)
