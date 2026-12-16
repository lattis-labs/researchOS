---
name: research-classification
description: Classify ResearchOS LLM papers into existing area IDs and assess coverage of automatic topic suggestions.
---

Join research_topics to discovery_papers by paper_id and areas by area_id, scoped to one run. Inspect unclassified records with a left join. Review the title and available abstract against area descriptions. The patterns in scripts/scan_acl.py can overmatch incidental words such as evaluation. Preserve multiple relevant labels and flag uncertain assignments.

Return proposed area IDs and a short rationale per change. For rankings count distinct paper IDs per area, distinguish preprints and unverified records from proceedings, and identify limited feeds. Compare windows only when source coverage is comparable. Missing records alone do not establish a research gap.
