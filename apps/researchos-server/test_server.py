"""Tests for the team server. GitHub, Claude and Whisper are replaced with fakes, so no keys or network are needed.

Run from the repository root:
    python -m unittest discover -s apps/researchos-server -v
"""

import json
import os
import unittest
from types import SimpleNamespace
from unittest import mock

os.environ.setdefault("ANTHROPIC_API_KEY", "test")
os.environ.setdefault("OPENAI_API_KEY", "test")

import server  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

IDEAS = {"summary": "A study of attention.", "ideas": [{
    "title": "Scale XSA", "problem": "p", "hypothesis": "h", "approach": "a", "evaluation": "e",
    "risk": "r", "grounding": "g", "topics": ["architecture"]}]}


class FakeGitHub:
    status = 200

    def __init__(self, *a, **k): pass
    async def __aenter__(self): return self
    async def __aexit__(self, *a): return False
    async def get(self, url, headers):
        FakeGitHub.seen = (url, headers["Authorization"])
        return SimpleNamespace(status_code=FakeGitHub.status)


def reply(text=json.dumps(IDEAS), stop="end_turn"):
    return SimpleNamespace(stop_reason=stop, content=[SimpleNamespace(type="thinking"), SimpleNamespace(type="text", text=text)])


class ServerTest(unittest.TestCase):
    def setUp(self):
        server._members.clear()
        FakeGitHub.status = 200
        self.claude = mock.MagicMock()
        self.claude.beta.messages.create.return_value = reply()
        self.whisper = mock.MagicMock()
        self.whisper.audio.transcriptions.create.return_value = SimpleNamespace(text="We discussed tool retrieval for agents.")
        patches = [mock.patch.object(server.httpx, "AsyncClient", FakeGitHub),
                   mock.patch.object(server, "claude", lambda: self.claude),
                   mock.patch.object(server, "whisper", lambda: self.whisper)]
        for p in patches:
            p.start()
            self.addCleanup(p.stop)
        self.client = TestClient(server.app)
        self.auth = {"Authorization": "Bearer gh-token"}

    def post(self, name, data, content_type, headers=None, notes=""):
        return self.client.post("/api/ideas", files={"file": (name, data, content_type)}, data={"notes": notes},
                                headers=self.auth if headers is None else headers)

    def test_health_reports_configured_features(self):
        self.assertEqual(self.client.get("/api/health").json(), {"ideas": True, "audio": True, "model": server.MODEL})

    def test_site_is_served(self):
        r = self.client.get("/")
        self.assertEqual(r.status_code, 200)
        self.assertIn("ResearchOS", r.text)

    def test_requires_github_token(self):
        self.assertEqual(self.post("a.pdf", b"%PDF", "application/pdf", headers={}).status_code, 401)
        self.claude.beta.messages.create.assert_not_called()

    def test_rejects_token_without_repo_access(self):
        FakeGitHub.status = 404
        r = self.post("a.pdf", b"%PDF", "application/pdf")
        self.assertEqual(r.status_code, 403)
        self.assertEqual(FakeGitHub.seen, (f"https://api.github.com/repos/{server.REPO}", "Bearer gh-token"))
        self.claude.beta.messages.create.assert_not_called()

    def test_membership_is_cached(self):
        self.post("a.pdf", b"%PDF", "application/pdf")
        FakeGitHub.status = 500
        self.assertEqual(self.post("a.pdf", b"%PDF", "application/pdf").status_code, 200)

    def test_pdf_goes_to_claude_as_a_document(self):
        r = self.post("paper.pdf", b"%PDF-1.7 data", "application/pdf", notes="one GPU")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json(), {**IDEAS, "transcript": "", "source": "paper.pdf"})
        kw = self.claude.beta.messages.create.call_args.kwargs
        self.assertEqual(kw["model"], "claude-opus-5-5")
        self.assertEqual(kw["fallbacks"], "default")
        self.assertEqual(kw["betas"], ["server-side-fallback-2026-07-01"])
        self.assertEqual(kw["thinking"], {"type": "adaptive"})
        self.assertEqual(kw["output_config"]["format"]["type"], "json_schema")
        doc, ask = kw["messages"][0]["content"]
        self.assertEqual(doc["type"], "document")
        self.assertEqual(doc["source"]["media_type"], "application/pdf")
        self.assertIn("one GPU", ask["text"])
        self.whisper.audio.transcriptions.create.assert_not_called()

    def test_audio_is_transcribed_first(self):
        r = self.post("memo.m4a", b"audio-bytes", "audio/mp4")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["transcript"], "We discussed tool retrieval for agents.")
        self.assertEqual(self.whisper.audio.transcriptions.create.call_args.kwargs["file"], ("memo.m4a", b"audio-bytes"))
        source = self.claude.beta.messages.create.call_args.kwargs["messages"][0]["content"][0]
        self.assertEqual(source["type"], "text")
        self.assertIn("tool retrieval", source["text"])

    def test_audio_without_openai_key(self):
        with mock.patch.dict(os.environ, {"OPENAI_API_KEY": ""}):
            self.assertEqual(self.post("memo.mp3", b"x", "audio/mpeg").status_code, 503)

    def test_unsupported_file(self):
        self.assertEqual(self.post("notes.docx", b"x", "application/octet-stream").status_code, 415)

    def test_oversized_audio(self):
        self.assertEqual(self.post("long.wav", b"x" * (server.MAX_AUDIO + 1), "audio/wav").status_code, 413)
        self.whisper.audio.transcriptions.create.assert_not_called()

    def test_refusal_and_truncation(self):
        self.claude.beta.messages.create.return_value = reply("", "refusal")
        self.assertEqual(self.post("a.pdf", b"%PDF", "application/pdf").status_code, 422)
        self.claude.beta.messages.create.return_value = reply("{", "max_tokens")
        self.assertEqual(self.post("a.pdf", b"%PDF", "application/pdf").status_code, 502)


if __name__ == "__main__":
    unittest.main()
