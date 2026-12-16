from datetime import date
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

from scripts import discovery_sources as feeds, inventory, run_discovery as pipeline

END = date(2026, 12, 15)
ACL = b"""<collection id="2026.acl"><volume id="long" type="proceedings">
<meta><year>2026</year><month>July</month><venue>acl</venue></meta>
<paper id="1"><title>LLM reasoning &lt;script&gt;</title><author><first>A</first><last>B</last></author>
<doi>10.18653/v1/2026.acl-long.1</doi><abstract>We propose a benchmark. Our method cannot scale.</abstract>
</paper></volume></collection>"""
SEMANTIC = json.dumps(
    {
        "data": [
            dict(
                paperId="xyz",
                authors=[{"name": "A B"}],
                title="LLM reasoning",
                publicationDate="2026-07-02",
                externalIds={"DOI": "10.18653/v1/2026.acl-long.1"},
            )
        ]
    }
)


class DiscoveryTests(unittest.TestCase):
    def setUp(self):
        self.db = inventory.connect(":memory:")
        self.addCleanup(self.db.close)
        inventory.sync(
            self.db,
            str(END),
            [],
            dict(
                topics=[dict(id=k, name=k, description=k) for k in pipeline.TOPICS],
                papers=[],
                ideas=[],
            ),
        )

    def collect(self, inputs):
        with patch.object(feeds, "fetch", side_effect=list(inputs.values())):
            return pipeline.discover(self.db, END, list(inputs))

    def test_conference_scope_is_independent_of_keywords(self):
        raw = ACL.replace(b"LLM reasoning &lt;script&gt;", b"Forest growth")
        short = raw.split(b">", 1)[1].replace(b"long", b"short")
        acl = raw.replace(b"</collection>", short)
        emnlp = (
            raw.replace(b"acl", b"emnlp")
            .replace(b"long", b"main")
            .replace(b"/v1/", b"/")
        )
        run = self.collect(
            {
                "acl": acl,
                "emnlp": emnlp,
                "semantic": SEMANTIC.replace("LLM reasoning", "Forest growth"),
            }
        )
        rows = self.db.execute(
            "SELECT source,included FROM discovery_sources WHERE run_id=?", (run,)
        )
        self.assertEqual(dict(rows), {"acl": 2, "emnlp": 1, "semantic": 0})
        self.assertEqual(inventory.report(self.db)["publications"], [])
        queries = []
        self.db.set_trace_callback(queries.append)
        with tempfile.TemporaryDirectory() as folder:
            result = pipeline.render(self.db, run, Path(folder))
        self.assertEqual(result["distinct_records"], 3)
        self.assertLessEqual(len(queries), 8)

    def test_openreview_pages_and_interrupted_scan(self):
        def read(name, url, params):
            self.assertEqual(params["content.venueid"], "ICLR.cc/2026/Conference")
            self.assertNotIn("search", params)
            start = params["offset"]
            notes = [
                dict(
                    id=str(i),
                    pdate=1782864000000,
                    content={
                        "venueid": {"value": params["content.venueid"]},
                        "authors": {"value": ["A B"]},
                        "title": {"value": f"Forests {i}"},
                    },
                )
                for i in range(start, min(start + 100, 101))
            ]
            return json.dumps(dict(count=101, notes=notes))

        pages = list(
            feeds.bulk.pages("openreview", date(2026, 6, 15), END, read, feeds.PMLR)
        )
        self.assertEqual([len(p["notes"]) for p in pages], [100, 1])

        def interrupted():
            yield pages[0]
            raise HTTPError("secret", 403, "secret", None, None)

        run = self.collect({"openreview": interrupted()})
        row = self.db.execute(
            "SELECT status,included,error FROM discovery_sources WHERE run_id=?", (run,)
        ).fetchone()
        self.assertEqual(tuple(row), ("partial", 100, "HTTP 403"))
        self.assertEqual(
            self.db.execute("SELECT COUNT(*) FROM discovery_papers").fetchone()[0], 100
        )

    def test_index_rejects_repeated_pages(self):
        def read(name, url, params):
            self.assertIn(feeds.bulk.INDEXES["sigir"], params["filter"])
            self.assertNotIn("search", params)
            return json.dumps(
                dict(
                    meta=dict(count=200, next_cursor="b"),
                    results=[{"id": str(i)} for i in range(100)],
                )
            )

        with self.assertRaisesRegex(ValueError, "Repeated publication"):
            list(feeds.bulk.pages("sigir", date(2026, 6, 15), END, read, feeds.PMLR))

    def test_doi_keeps_official_record_and_provenance(self):
        for _ in range(2):
            run = self.collect({"semantic": SEMANTIC, "acl": ACL})
            papers = self.db.execute(
                "SELECT * FROM discovery_papers WHERE run_id=?", (run,)
            ).fetchall()
            self.assertEqual(len(papers), 1)
            self.assertEqual(papers[0]["status"], "proceedings")
            pid = papers[0]["id"]
            self.assertEqual(
                self.db.execute(
                    "SELECT count(*) FROM source_provenance WHERE paper_id=?", (pid,)
                ).fetchone()[0],
                2,
            )
            self.assertEqual(
                dict(
                    self.db.execute(
                        "SELECT category,passage FROM paper_contributions WHERE paper_id=?",
                        (pid,),
                    )
                )["limitation"],
                "Our method cannot scale.",
            )
        self.assertEqual(inventory.report(self.db)["publications"], [])
        with tempfile.TemporaryDirectory() as folder:
            summary = pipeline.render(self.db, run, Path(folder))
            self.assertEqual(summary["monthly_proceedings"]["2026-07"]["reasoning"], 1)
            self.assertNotIn(
                "LLM reasoning <script>", (Path(folder) / "discovery.html").read_text()
            )

    def test_failures_are_visible_and_private(self):
        run = self.collect(
            {
                "acl": ACL,
                "semantic": HTTPError("secret", 429, "secret", None, None),
                "arxiv": b"<broken",
            }
        )
        self.assertEqual(
            self.db.execute(
                "SELECT status FROM discovery_runs WHERE id=?", (run,)
            ).fetchone()[0],
            "partial",
        )
        self.assertEqual(
            dict(self.db.execute("SELECT source,error FROM discovery_sources"))[
                "semantic"
            ],
            "HTTP 429",
        )
        self.assertEqual(
            self.db.execute("SELECT count(*) FROM discovery_papers").fetchone()[0], 1
        )
        self.collect({"openalex": b"{}"})
        self.assertEqual(
            self.db.execute(
                "SELECT status FROM discovery_runs ORDER BY id DESC LIMIT 1"
            ).fetchone()[0],
            "failed",
        )

    def test_preprint_and_window(self):
        feed = b"""<feed xmlns="http://www.w3.org/2005/Atom"><entry><id>http://arxiv.org/abs/2606.12345v2</id>
        <published>2026-06-15T00:00:00Z</published><author><name>Author</name></author><title>LLM agents</title>
        </entry></feed>"""
        self.collect({"arxiv": feed})
        paper = self.db.execute("SELECT * FROM discovery_papers").fetchone()
        self.assertEqual(paper["status"], "preprint")
        self.assertTrue(paper["url"].endswith("2606.12345"))
        self.collect({"arxiv": feed.replace(b"06-15", b"06-14")})
        self.assertEqual(
            self.db.execute("SELECT count(*) FROM discovery_papers").fetchone()[0], 1
        )

    def test_openalex_retraction_and_abstract(self):
        p = dict(
            id="https://openalex.org/W123",
            title="LLM agents",
            publication_date="2026-07-20",
            is_retracted=False,
            authorships=[{"author": {"display_name": "Test"}}],
            abstract_inverted_index={"reasoning": [1], "LLM": [0]},
        )
        rows = list(
            feeds.openalex(json.dumps(dict(results=[p, dict(p, is_retracted=True)])))
        )
        self.assertEqual([r["abstract"] for r in rows], ["LLM reasoning"])

    def test_icml_publication_and_event_dates(self):
        html = b"""Held on 06-11 July 2026 Published as Volume 306 by the Proceedings of Machine Learning Research on 29 September 2026
        <div class="paper"><p class="title">LLM agents</p><span class="authors">A,&nbsp;B</span>
        <a href="https://proceedings.mlr.press/v306/test.html">abs</a>"""
        (row,) = feeds.pmlr(("v306", "2026", html))
        self.assertEqual(row["abstract"], "")
        bib = b"""@InProceedings{pmlr-v306-test,
          url = {https://proceedings.mlr.press/v306/test.html},
          abstract = {Testing {nested} braces.}
        }"""
        (enriched,) = feeds.pmlr(("v306", "2026", html, bib))
        self.assertEqual(enriched["abstract"], "Testing {nested} braces.")
        self.assertEqual(row["published"], "2026-09-29")
        self.assertEqual(row["edition"][-2:], ("2026-07-06", "2026-07-11"))

    def test_openreview_venue_and_no_submission_date_fallback(self):
        note = dict(
            id="x",
            content={
                "venueid": {"value": "ICLR.cc/2026/Conference"},
                "authors": {"value": ["Test"]},
                "title": {"value": "LLM evaluation"},
            },
        )
        notes = json.dumps({"notes": [note, dict(note, pdate=1782864000000)]})
        (row,) = feeds.openreview(notes)
        self.assertEqual(row["published"], "2026-07-01")
        self.assertEqual(row["status"], "venue-listed")
