# ResearchOS team server

Serves the ResearchOS site and powers the **Idea lab**: upload a PDF or an audio recording and get research ideas back.

- PDFs go straight to Claude (`claude-opus-5-5` by default).
- Audio is transcribed with OpenAI Whisper first, then the transcript goes to Claude.
- The Anthropic and OpenAI keys stay on the server. Browsers never see them.
- Only team members can use it: each request carries the GitHub token people already connect for discussions and the tracker, and the server checks that the token can read the team repository.
- Uploads are processed in memory and discarded. Results are shown only to the person who uploaded until they share them.

## Run it

Python 3.11 or later, from the repository root:

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r apps/researchos-server/requirements.txt

export ANTHROPIC_API_KEY=...   # from console.anthropic.com
export OPENAI_API_KEY=...      # from platform.openai.com, needed only for audio
uvicorn server:app --app-dir apps/researchos-server --host 0.0.0.0 --port 8030
```

Open http://localhost:8030/ and go to **Idea lab**. Without `OPENAI_API_KEY`, PDFs still work and audio uploads are turned off. See `.env.example` for optional settings (repository, model, transcription model).

Never commit keys. `.env` is already in `.gitignore`.

## Host it for the team

Any host that runs a Python web process works, for example Render, Fly.io or Railway:

- Start command: `uvicorn server:app --app-dir apps/researchos-server --host 0.0.0.0 --port $PORT`
- Environment variables: `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`
- Then set `siteUrl` in `apps/researchos-web/community.js` to the public address, so shared messages link back into ResearchOS.

## Costs

Each PDF or transcript is one Claude request, billed to the team's Anthropic account. Audio transcription is billed per minute to the OpenAI account. Set spending limits in both consoles.

## Tests

```bash
python -m unittest discover -s apps/researchos-server -v
```

GitHub, Claude and Whisper are replaced with fakes in the tests, so they need no keys or network.
