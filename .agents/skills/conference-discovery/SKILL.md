---
name: conference-discovery
description: Find ResearchOS conference editions, proceedings, event dates and deadlines, and check which research areas they cover.
---

Run `python3 scripts/run_discovery.py --sources acl pmlr openreview` from the repository root for ACL long papers, ICML and ICLR. Inspect research-inventory/discovery.json and join discovery_papers.edition_id to conference_editions in research.db. Check run status and scope before reporting coverage.

Report publication dates separately from event_start and event_end. Preserve month precision. Check official calls for missing event dates and submission deadlines, including track, timezone and deadline type. Cite the official page and leave unknowns unset. The feeds sample selected editions. Do not represent them as a comprehensive conference list.
