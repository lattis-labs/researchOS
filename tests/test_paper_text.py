import json
from pathlib import Path
import sqlite3
import tempfile
import unittest
from unittest.mock import patch
import zlib

from scripts import paper_text as pt


class FullTextTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.out = Path(folder.name)
        key = "2026.acl-long.99"
        self.p = dict(
            id=42,
            source="acl",
            external_id=key,
            doi="10.18653/v1/" + key,
            title="Learning <script> from Experience",
            url=f"https://aclanthology.org/{key}/",
        )
        self.path = pt.pdf_file(self.out, pt.pdf_url(self.p))
        self.path.parent.mkdir()
        self.pages = [
            self.p["title"]
            + "\nAbstract\nWe propose a method that should never appear in the extracted body text.",
            "Methods\nWe propose a new method that preserves\ncomplete sentences including negation.\n\n"
            + "Additional body text. " * 90
            + "\nReferences\nFuture work should never be extracted from the titles of cited papers.",
        ]

    def test_lossless_evidence_and_removal(self):
        self.path.write_bytes(b"%PDF-1.4\n%%EOF")
        with patch.object(pt, "extract", return_value=self.pages) as parse:
            first = pt.build([self.p], self.out, 1)
            self.assertEqual(first, pt.build([self.p], self.out, 1))
            parse.assert_called_once()
        evidence = first[0]["evidence"]
        self.assertEqual(list(evidence), ["method"])
        self.assertIn("preserves\ncomplete", evidence["method"]["text"])
        self.assertEqual(evidence["method"]["page"], 2)
        self.assertNotIn("Learning <script>", (self.out / "evidence.html").read_text())
        with sqlite3.connect(self.out / "text.db") as db:
            blob = db.execute("SELECT content FROM documents").fetchone()[0]
            self.assertEqual(json.loads(zlib.decompress(blob)), self.pages)
            self.path.unlink()
            self.assertEqual(pt.build([self.p], self.out, 1), [])
            self.assertEqual(
                db.execute("SELECT count(*) FROM active_papers").fetchone()[0], 0
            )
            self.assertEqual(
                json.loads((self.out / "evidence.json").read_text())["papers"], []
            )

    def test_title_mismatch_unreadable_and_truncated(self):
        for pages in (
            self.pages[:1],
            [self.p["title"], "  "],
            ["Different title", self.pages[1]],
        ):
            with self.assertRaises(ValueError):
                pt.validate(pages, self.p["title"])
        self.path.write_bytes(b"%PDF-1.4")
        with patch.object(pt, "extract") as extract:
            self.assertFalse(pt.build([self.p], self.out, 1))
            extract.assert_not_called()

    def test_only_official_links(self):
        for change in (
            dict(url="https://example.org/"),
            dict(doi=""),
            dict(source="emnlp"),
        ):
            with self.assertRaises(ValueError):
                pt.pdf_url(dict(self.p, **change))

    def test_field_index_audit_and_tampering(self):
        from scripts.audit_evidence import audit

        self.path.write_bytes(b"%PDF-1.4\n%%EOF")
        with patch.object(pt, "extract", return_value=self.pages):
            pt.build([self.p], self.out, 1)
            result = audit(self.out, reparse=True)
        self.assertEqual(result["passages"], 1)
        with sqlite3.connect(self.out / "text.db") as db:
            self.assertEqual(
                db.execute("SELECT COUNT(*) FROM evidence_fields").fetchone()[0], 8
            )
            self.assertEqual(
                db.execute(
                    "SELECT COUNT(*) FROM evidence_fields WHERE page IS NULL"
                ).fetchone()[0],
                7,
            )
            db.execute("UPDATE evidence_fields SET start=start+1 WHERE field='method'")
        with self.assertRaises(ValueError):
            audit(self.out)

    def test_tie_budget_abstention_and_cached_selection(self):
        from scripts.evidence_selector import Selector

        with sqlite3.connect(":memory:") as db:
            pick = Selector(db, 1, lambda prompt: "B")
            options = [
                (5, "method", 1, "Methods", 0, 5),
                (5, "method", 1, "Methods", 6, 6),
            ]
            refs, _ = pt.select(options, ["First second"], "Study", pick)
            self.assertEqual(refs["method"]["text"], "second")
            self.assertEqual(refs["method"]["selection"], "model")
            self.assertEqual(pick.calls, 1)
            again, _ = pt.select(
                options, ["First second"], "Study", Selector(db, 0, self.fail)
            )
            self.assertEqual(again, refs)
            tied, _ = pt.select(options, ["First second"], "Changed", pick)
            self.assertEqual(tied["method"]["selection"], "tied")
            empty, missing = pt.select(
                options,
                ["First second"],
                "Changed",
                Selector(db, 1, lambda prompt: "C"),
            )
            self.assertFalse(empty)
            self.assertEqual(missing["method"], "model abstained")
            with self.assertRaises(ValueError):
                pt.excerpt(["First"], options[1])

    def test_distinct_prior_work_setup_and_numerical_evidence(self):
        pages = [
            "Related Work\nPrior studies typically rely on a fixed retrieval policy and a static index.\n"
            "Experimental Setup\nWe train our models on a multilingual dataset with a fixed document budget.\n"
            "Results\nOur results show an improvement of 28% on an unrelated evaluation.\n"
            "Table 2 shows that our method improves accuracy by 4% on the held-out dataset."
        ]
        options = pt.candidates(pages)
        with sqlite3.connect(":memory:") as db:
            refs, _ = pt.select(options, pages, "Demo", pt.Selector(db))
        self.assertIn("experimental setup", refs)
        self.assertIn("existing methods", refs)
        self.assertEqual(refs["findings"]["references"], ["Table 2"])
        self.assertFalse(any("28%" in pt.excerpt(pages, o) for o in options))

    def test_download_reuses_complete_file_and_replaces_partial(self):
        def fake(cmd, check):
            Path(cmd[-1]).write_bytes(b"%PDF-1.4\n%%EOF")

        self.path.write_bytes(b"%PDF-1.4")
        with patch.object(pt.subprocess, "run", side_effect=fake) as curl:
            pt.download(self.out, self.p)
            pt.download(self.out, self.p)
            curl.assert_called_once()
        self.assertTrue(self.path.read_bytes().endswith(b"%%EOF"))

    def test_tex_title_variants_still_require_matching_words(self):
        pt.validate(
            ["Metric for NL→FOL", self.pages[1]], r"Metric for NL\rightarrowFOL"
        )
        pt.validate(["S-SPPO Study", self.pages[1]], r"$\textitS$-SPPO Study")
        with self.assertRaises(ValueError):
            pt.validate(["Other study", self.pages[1]], r"$\textitS$-SPPO Study")

    def test_wrapped_title_does_not_end_extraction(self):
        pages = [
            "Reasoning over Web\nReferences\nAbstract\nAn abstract.",
            self.pages[1],
        ]
        self.assertEqual([r[1] for r in pt.candidates(pages)], ["method"])
