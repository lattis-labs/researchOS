"""ResearchOS team server.

Serves the static site and turns an uploaded PDF or audio recording into research ideas.
The Anthropic and OpenAI keys live only in this process's environment. Callers prove they
are on the team with the same GitHub token the site uses for discussions and the tracker:
the token must be able to read the team repository.

Uploads are processed in memory and never written to disk or kept after the response.
"""

import base64
import hashlib
import json
import os
import time
from pathlib import Path

import anthropic
import httpx
import openai
from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.staticfiles import StaticFiles

SITE = Path(__file__).resolve().parent.parent / "researchos-web"
REPO = os.environ.get("RESEARCHOS_REPO", "lattis-labs/researchOS")
MODEL = os.environ.get("RESEARCHOS_MODEL", "claude-opus-5-5")
TRANSCRIBE_MODEL = os.environ.get("RESEARCHOS_TRANSCRIBE_MODEL", "whisper-1")
MAX_PDF = 32 * 1024 * 1024  # Claude's request limit
MAX_AUDIO = 25 * 1024 * 1024  # Whisper's upload limit
AUDIO_TYPES = {"mp3", "mp4", "mpeg", "mpga", "m4a", "wav", "webm", "ogg", "flac"}
# Catalog research areas, matching data.js, so the site can suggest calls for each idea.
TOPICS = ["continual-learning", "reasoning", "post-training", "distillation", "efficiency",
          "agents", "evaluation", "personalization", "retrieval", "architecture"]

app = FastAPI(title="ResearchOS")

# ---------- Team check ----------
_members: dict[str, float] = {}
MEMBER_TTL = 600


async def require_member(authorization: str | None) -> None:
    token = (authorization or "").removeprefix("Bearer ").strip()
    if not token:
        raise HTTPException(401, "Connect GitHub in ResearchOS first.")
    key = hashlib.sha256(token.encode()).hexdigest()
    if _members.get(key, 0) > time.time():
        return
    async with httpx.AsyncClient(timeout=15) as client:
        r = await client.get(f"https://api.github.com/repos/{REPO}",
                             headers={"Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json"})
    if r.status_code != 200:
        raise HTTPException(403, f"This GitHub token cannot see {REPO}, so it is not on the team.")
    _members[key] = time.time() + MEMBER_TTL


# ---------- Model calls ----------
IDEA_SCHEMA = {
    "type": "object",
    "properties": {
        "summary": {"type": "string"},
        "ideas": {"type": "array", "items": {
            "type": "object",
            "properties": {
                "title": {"type": "string"},
                "problem": {"type": "string"},
                "hypothesis": {"type": "string"},
                "approach": {"type": "string"},
                "evaluation": {"type": "string"},
                "risk": {"type": "string"},
                "grounding": {"type": "string"},
                "topics": {"type": "array", "items": {"type": "string", "enum": TOPICS}},
            },
            "required": ["title", "problem", "hypothesis", "approach", "evaluation", "risk", "grounding", "topics"],
            "additionalProperties": False,
        }},
    },
    "required": ["summary", "ideas"],
    "additionalProperties": False,
}

SYSTEM = """You help a small team of language model researchers turn source material into research ideas they could pursue and publish.

The material is a paper, draft, notes, or a transcript of a recorded discussion. First summarize what it covers in 3-5 sentences. Then propose 3 to 5 distinct research ideas that build on it.

For each idea:
- problem: the gap or open question, in plain language.
- hypothesis: a specific, testable claim.
- approach: the method and the first experiment a small team could run.
- evaluation: datasets, baselines and metrics that would show whether it worked.
- risk: the main reason it might fail or already be done.
- grounding: which part of the material the idea comes from, so the reader can check it. Say clearly when an idea goes beyond the material.
- topics: the matching research areas from the allowed list.

Novelty has not been checked against the literature. Do not claim an idea is new or unexplored; say what a literature search should confirm. If the material is too thin or off-topic for research ideas, say so in the summary and return fewer ideas."""

_claude = None
_openai = None


def claude() -> anthropic.Anthropic:
    global _claude
    if _claude is None:
        _claude = anthropic.Anthropic()  # reads ANTHROPIC_API_KEY
    return _claude


def whisper() -> openai.OpenAI:
    global _openai
    if _openai is None:
        _openai = openai.OpenAI()  # reads OPENAI_API_KEY
    return _openai


def generate_ideas(source: list[dict], notes: str) -> dict:
    ask = "Generate research ideas from this material."
    if notes:
        ask += f"\n\nThe researcher adds: {notes}"
    response = claude().beta.messages.create(
        model=MODEL,
        max_tokens=16000,
        system=SYSTEM,
        thinking={"type": "adaptive"},
        output_config={"effort": "high", "format": {"type": "json_schema", "schema": IDEA_SCHEMA}},
        betas=["server-side-fallback-2026-07-01"],
        fallbacks="default",
        messages=[{"role": "user", "content": [*source, {"type": "text", "text": ask}]}],
    )
    if response.stop_reason == "refusal":
        raise HTTPException(422, "Claude declined to generate ideas from this material.")
    if response.stop_reason == "max_tokens":
        raise HTTPException(502, "The response was cut off. Try a shorter document or recording.")
    text = next((b.text for b in response.content if b.type == "text"), "")
    return json.loads(text)


def transcribe(name: str, data: bytes) -> str:
    result = whisper().audio.transcriptions.create(model=TRANSCRIBE_MODEL, file=(name, data))
    return result.text


# ---------- API ----------
@app.get("/api/health")
def health():
    return {"ideas": bool(os.environ.get("ANTHROPIC_API_KEY")), "audio": bool(os.environ.get("OPENAI_API_KEY")), "model": MODEL}


@app.post("/api/ideas")
async def ideas(file: UploadFile = File(...), notes: str = Form(""), authorization: str | None = Header(None)):
    await require_member(authorization)
    name = file.filename or "upload"
    ext = name.rsplit(".", 1)[-1].lower() if "." in name else ""
    data = await file.read(MAX_PDF + 1)
    notes = notes.strip()[:2000]
    transcript = ""
    try:
        if ext == "pdf" or file.content_type == "application/pdf":
            if len(data) > MAX_PDF:
                raise HTTPException(413, "PDFs must be under 32 MB.")
            source = [{"type": "document", "source": {"type": "base64", "media_type": "application/pdf",
                                                      "data": base64.standard_b64encode(data).decode()}}]
        elif ext in AUDIO_TYPES or (file.content_type or "").startswith("audio/"):
            if not os.environ.get("OPENAI_API_KEY"):
                raise HTTPException(503, "Audio is not set up on this server. Ask the admin to add an OpenAI key.")
            if len(data) > MAX_AUDIO:
                raise HTTPException(413, "Recordings must be under 25 MB. Split longer ones or export at a lower bitrate.")
            transcript = transcribe(name if ext in AUDIO_TYPES else name + ".webm", data)
            if not transcript.strip():
                raise HTTPException(422, "No speech was found in the recording.")
            source = [{"type": "text", "text": f"Transcript of a recorded discussion:\n\n{transcript}"}]
        else:
            raise HTTPException(415, "Upload a PDF or an audio file (mp3, m4a, wav, webm, ogg or flac).")
        result = generate_ideas(source, notes)
    except anthropic.RateLimitError:
        raise HTTPException(429, "Claude is busy right now. Try again in a minute.")
    except anthropic.AuthenticationError:
        raise HTTPException(503, "The server's Anthropic key was rejected. Ask the admin to check it.")
    except anthropic.BadRequestError as e:
        raise HTTPException(400, f"Claude could not read this file: {e.message}")
    except anthropic.APIStatusError as e:
        raise HTTPException(502, f"Claude returned an error ({e.status_code}). Try again.")
    except anthropic.APIConnectionError:
        raise HTTPException(502, "Could not reach Claude. Try again.")
    except openai.APIError as e:
        raise HTTPException(502, f"Transcription failed: {getattr(e, 'message', e)}")
    return {**result, "transcript": transcript, "source": name}


# The site, last so /api routes take priority.
app.mount("/", StaticFiles(directory=SITE, html=True), name="site")
