---
name: researchos-ideas
description: Inspect the ResearchOS SQL idea inventory, trace proposals to source papers, check for overlapping ideas, and register a team or generated proposal for a research area.
---

From the repository root run `python3 scripts/inventory.py report`. If uninitialized, first run `python3 scripts/inventory.py sync`. Filter ideas by membership in area_ids and inspect papers for the original links. Origin paper means a curated method summary. Editorial, generated and team entries are proposals. Archived sources may require rechecking.

Before proposing a new study compare hypotheses, baselines and metrics across adjacent areas. Name the closest prior idea and explain what outcome would distinguish the proposed test. Check primary sources before claiming a gap. Report unresolved novelty explicitly.

When asked to save a proposal, use the exact area and paper IDs from the inventory. Repeat --paper for additional sources. Use --origin team for user-authored hypotheses and generated for agent proposals.

```sh
python3 scripts/inventory.py add held-out-retention --origin generated --area continual-learning \
  --paper oa-W7125915072 --title "Retention under a held-out domain shift" \
  --hypothesis "Held-out retention declines less with domain-balanced replay" \
  --baseline "Uniform replay at equal tokens" --metric "Mean held-out accuracy change across paired seeds"
```

This example is illustrative. Use the actual proposal and a unique lowercase slug. Verify the local- prefixed ID and all source links in the report. Return the generated page path. Registration records an unreviewed proposal and grants no execution approval.
