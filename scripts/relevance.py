"""Rank private conference candidates by semantic similarity to research areas."""

import argparse
import hashlib
import json
from pathlib import Path

if __package__:
    from . import inventory
else:
    import inventory

MODEL = "sentence-transformers/all-MiniLM-L6-v2"
REVISION = "1110a243fdf4706b3f48f1d95db1a4f5529b4d41"
LENGTH = 160
VERSION = f"{MODEL}@{REVISION}/{LENGTH}"


def encoder():
    import torch

    if __package__:
        from .text_runtime import prepare_text_imports
    else:
        from text_runtime import prepare_text_imports
    prepare_text_imports()
    from sentence_transformers import SentenceTransformer

    torch.set_num_threads(min(torch.get_num_threads(), 6))
    model = SentenceTransformer(MODEL, revision=REVISION, device="cpu")
    model.max_seq_length = LENGTH
    return lambda texts: model.encode(
        texts, batch_size=32, normalize_embeddings=True, show_progress_bar=False
    )


def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()


def cached(db, namespace, pool):
    """Read float32 arrays in bounded SQLite queries."""
    import numpy as np

    found = {}
    for start in range(0, len(pool), 500):
        batch = pool[start : start + 500]
        slots = ",".join("?" for _ in batch)
        for key, blob in db.execute(
            f"SELECT digest,vector FROM semantic_vectors WHERE model=? AND digest IN ({slots})",
            (namespace, *batch),
        ):
            found[key] = np.frombuffer(blob, dtype="<f4")
    return found


def vectors(db, texts, encode=None):
    """Share content-addressed vectors across runs and checkpoint each batch."""
    import numpy as np

    keys = [digest(t) for t in texts]
    unique = dict(zip(keys, texts))
    found = cached(db, VERSION, list(unique))
    missing = [key for key in unique if key not in found]
    if missing and encode is None:
        encode = encoder()
    for start in range(0, len(missing), 256):
        batch = missing[start : start + 256]
        data = np.asarray(encode([unique[key] for key in batch]), dtype="<f4")
        if data.ndim != 2 or len(data) != len(batch) or not np.isfinite(data).all():
            raise ValueError("Invalid semantic vectors")
        with db:
            db.executemany(
                "INSERT OR IGNORE INTO semantic_vectors VALUES (?,?,?)",
                [(VERSION, k, v.tobytes()) for k, v in zip(batch, data)],
            )
        found.update(zip(batch, data))
    return np.stack([found[k] for k in keys]), len(missing)


def candidates(db, run):
    return [
        dict(r)
        for r in db.execute(
            """SELECT p.id,p.title,p.url,p.venue,p.status,p.possible_duplicate,
        coalesce(a.abstract,'') abstract FROM discovery_papers p
        LEFT JOIN paper_abstracts a ON a.paper_id=p.id WHERE p.run_id=? ORDER BY p.id""",
            (run,),
        )
    ]


def document(p):
    return (p["title"] + ". " + p["abstract"]).strip()


# Compare a paper's contribution to each area and to common adjacent subjects.
FOCUS = {
    "reasoning": "Mathematical reasoning, chain of thought, proof verification and test-time search in language models.",
    "post-training": "Aligning language models to human feedback with reward models, preference optimization, instruction tuning and reinforcement learning.",
    "agents": "Language agents plan, remember, call tools, navigate the web or write code to solve multi-step tasks.",
    "architecture": "Design and pretraining of generative language models with attention, transformers, mixture of experts and scaling laws.",
    "efficiency": "Speeding up language model inference with speculative decoding, KV cache compression, token pruning and quantization.",
    "retrieval": "Retrieval augmented generation, long context question answering, factual grounding and updating knowledge in language models.",
    "continual-learning": "Continual learning in language models, sequential fine-tuning and preventing catastrophic forgetting of prior knowledge.",
    "evaluation": "Evaluating language model responses for reliability, hallucinations, safety, bias and benchmark contamination.",
    "personalization": "Adapting conversational language models to individual users, personal preferences and dialogue history.",
    "distillation": "Knowledge distillation from a teacher language model to a smaller student through synthetic data, logits or reasoning traces.",
}
BACKGROUND = [
    "Image classification, object detection, image segmentation and visual recognition.",
    "Robot navigation, control policies, reinforcement learning and multi-agent games.",
    "Graph neural networks, node classification and link prediction.",
    "Classical statistics, optimization theory, regression and convergence bounds.",
    "Medical imaging, molecular structures, protein prediction and drug discovery.",
    "Speech recognition, acoustic signals, audio synthesis and music generation.",
    "Collaborative filtering, recommendation systems and user click prediction.",
    "Time series forecasting, sensor data and anomaly detection.",
    "Linguistic analysis of human language, syntax, morphology and annotated corpora.",
]
MIN_SCORE = 0.56
MIN_MARGIN = 0.10


def compact_scores(db, documents, areas, encode=None):
    """Keep exact area similarities and the strongest background similarity.

    The encoder checkpoints full vectors until the corresponding score rows
    are durable. Reference vectors remain reusable for new documents.
    """
    import numpy as np

    references = [FOCUS[a] for a in areas] + BACKGROUND
    profile = digest(json.dumps([areas, references]))
    namespace = f"{VERSION}/scores-v1/{profile}"
    keys = [digest(text) for text in documents]
    unique = dict(zip(keys, documents))
    found = cached(db, namespace, list(unique))
    if any(len(v) != len(areas) + 1 for v in found.values()):
        raise ValueError("Invalid compact score width")
    missing = [k for k in unique if k not in found]
    computed = 0
    if missing:
        matrix, computed = vectors(
            db, [unique[k] for k in missing] + references, encode
        )
        n = len(missing)
        raw = matrix[:n] @ matrix[n:].T
        # Reduce only the background columns. All downstream comparisons use
        # their maximum, including the margin check for the second area.
        width = len(areas)
        compact = np.column_stack((raw[:, :width], raw[:, width:].max(axis=1))).astype(
            "<f4", copy=False
        )
        protected = {digest(t) for t in references}
        with db:
            db.executemany(
                "INSERT OR REPLACE INTO semantic_vectors VALUES (?,?,?)",
                ((namespace, k, v.tobytes()) for k, v in zip(missing, compact)),
            )
            db.executemany(
                "DELETE FROM semantic_vectors WHERE model=? AND digest=?",
                ((VERSION, k) for k in missing if k not in protected),
            )
        found.update(zip(missing, compact))
    return np.stack([found[k] for k in keys]), computed


def rank(papers, areas, matrix):
    """Reference implementation for full embeddings."""
    n = len(papers)
    return decisions(papers, areas, matrix[:n] @ matrix[n:].T)


def decisions(papers, areas, similarities):
    """Apply current thresholds and verification rules even on cache hits."""
    for p, scores in zip(papers, similarities):
        topics = scores[: len(areas)]
        background = float(max(scores[len(areas) :]))
        best = float(max(topics))
        matches = [
            areas[i]
            for i in topics.argsort()[::-1][:2]
            if topics[i] >= MIN_SCORE
            and best - float(topics[i]) <= 0.04
            and float(topics[i]) - background >= MIN_MARGIN
        ]
        if p["status"] != "proceedings" or p["possible_duplicate"]:
            decision = "hold"
        elif not p["abstract"]:
            decision = "missing abstract"
        elif matches:
            decision = "review"
        else:
            decision = "uncertain"
        yield dict(
            paper_id=p["id"],
            model=VERSION,
            best_area=areas[int(topics.argmax())],
            similarity=best,
            background=background,
            decision=decision,
            matches=json.dumps(matches),
        )


def analyze(db, run, out, encode=None):
    if __package__:
        from .run_discovery import SCOPE
    else:
        from run_discovery import SCOPE
    papers = candidates(db, run)
    if not papers:
        raise ValueError("No discovery papers for this run")
    areas = [
        r[0] for r in db.execute("SELECT id FROM areas ORDER BY id") if r[0] in FOCUS
    ]
    if not areas:
        raise ValueError("No matching research areas")
    similarities, computed = compact_scores(
        db, [document(p) for p in papers], areas, encode
    )
    rows = list(decisions(papers, areas, similarities))
    with db:
        db.executemany(
            """INSERT OR REPLACE INTO semantic_scores
            (paper_id,model,best_area,similarity,background,decision,matches)
            VALUES (:paper_id,:model,:best_area,:similarity,:background,:decision,:matches)""",
            rows,
        )
    ranked = []
    counts = {}
    for p, r in zip(papers, rows):
        state = r["decision"]
        counts[state] = counts.get(state, 0) + 1
        if state == "review":
            ranked.append(
                dict(
                    id=p["id"],
                    title=p["title"],
                    venue=p["venue"],
                    url=p["url"],
                    score=round(r["similarity"], 4),
                    background=round(r["background"], 4),
                    areas=json.loads(r["matches"]),
                    keyword_miss=not bool(SCOPE.search(document(p))),
                )
            )
    ranked.sort(key=lambda r: (-r["score"], r["id"]))
    summary = dict(
        run=run,
        model=VERSION,
        scored=len(rows),
        computed=computed,
        counts=counts,
        keyword_misses=sum(p["keyword_miss"] for p in ranked),
    )
    out.mkdir(parents=True, exist_ok=True)
    (out / "relevance.json").write_text(
        json.dumps(dict(summary, papers=ranked), ensure_ascii=False, indent=2)
    )
    render(out, summary, ranked, areas)
    return summary


def render(out, summary, ranked, areas):
    from html import escape

    items = []
    for p in ranked:
        url = p["url"]
        title = escape(p["title"])
        if url.startswith("https://"):
            title = f'<a href="{escape(url)}">{title}</a>'
        labels = " · ".join(p["areas"])
        note = " · Missed by keyword search" if p["keyword_miss"] else ""
        items.append(
            f"""<article data-areas="{' '.join(p['areas'])}" data-miss="{int(p['keyword_miss'])}">
        <small>{escape(p['venue'])} · {labels}{note}</small><h3>{title}</h3>
        Similarity {p['score']:.3f} · Adjacent fields {p['background']:.3f}</article>"""
        )
    options = "".join(f"<option>{a}</option>" for a in areas)
    html = (
        f"""<!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width"><title>Semantic review</title>
    <style>body{{max-width:900px;margin:3rem auto;padding:0 5%;font:17px/1.5 system-ui;background:#f6f7f3;color:#163431}}
    a{{color:#075e64}}article{{background:white;border-radius:12px;padding:1rem;margin:1rem 0}}
    h3{{margin:.4rem 0}}select,label,output{{display:inline-block;padding:.5rem}}small{{color:#486863}}</style>
    <a href="index.html">← Research inventory</a><h1>Semantic review</h1>
    <p>Run {summary['run']} · {summary['scored']:,} scored · {len(ranked):,} proceedings candidates ·
    {summary['keyword_misses']:,} missed by the LLM keyword filter</p>
    <p>Proposed areas require review. Scores show cosine similarity to area descriptions and the closest adjacent field.
    Only the first {LENGTH} tokens of the title and abstract are encoded.</p>
    <select id="area" aria-label="Research area"><option value="">All areas</option>{options}</select>
    <label><input id="miss" type="checkbox"> Missed by keyword search</label><output id="total"></output>
    {''.join(items)}"""
        + """
    <script>
    const area=document.querySelector('#area'),miss=document.querySelector('#miss');
    function filter(){
      let count=0;
      for(const row of document.querySelectorAll('article')){
        row.hidden=(miss.checked && row.dataset.miss!=='1') ||
          (area.value!=='' && !row.dataset.areas.split(' ').includes(area.value));
        if(!row.hidden) count++;
      }
      document.querySelector('#total').textContent=count+' candidates';
    }
    area.onchange=miss.onchange=filter;
    filter();
    </script></html>"""
    )
    (out / "relevance.html").write_text(html, encoding="utf8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", default="research.db")
    parser.add_argument("--run", type=int)
    parser.add_argument("--out", type=Path, default=Path("research-inventory"))
    args = parser.parse_args()
    db = inventory.connect(args.db)
    try:
        run = (
            args.run
            if args.run is not None
            else db.execute("SELECT MAX(run_id) FROM discovery_papers").fetchone()[0]
        )
        print(json.dumps(analyze(db, run, args.out), indent=2))
    finally:
        db.close()


if __name__ == "__main__":
    main()
