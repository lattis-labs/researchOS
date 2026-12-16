---
name: researchos-judge
description: Run local independent language-model reviews of ResearchOS experiment protocols, inspect disagreements and summarize scientific concerns before human review.
---

Use an environment with scripts/requirements-judge.txt and cached instruction checkpoints. Run `python3 scripts/experiment_review.py judge --plans PATH` for the requested protocol file. Use --models for alternate cached checkpoints. Keep reviews separate and disclose shared model families. If a model fails, report the missing assessment and preserve completed scores.

Read research-inventory/reviews.json. Compare the two critiques with the actual controls and cited paper evidence. Report per-criterion weaknesses, disagreement and one concrete revision per supported objection. Check apparent contradictions and hallucinated recommendations. Scores are model preferences, not probabilities of correctness or publication.

Return each version fingerprint and state. Only a named human can attest scientific checks or issue an approval. Never treat a model rating, an invitation to review or a high average as authorization for a ticket, experiment or submission.
