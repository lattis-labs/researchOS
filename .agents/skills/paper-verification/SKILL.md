---
name: paper-verification
description: Review ResearchOS discovery candidates for publication status, retractions, version conflicts and duplicate records before catalog inclusion.
---

Use research-inventory/discovery.json or join discovery_papers to source_provenance by paper_id for the requested run. Inspect catalog_id, possible_duplicate, DOI, author order, URL and track. Compare title variants and preprint versions with official proceedings. A shared title alone does not prove identity.

Return a decision per record with supporting URLs and unresolved conflicts. Keep indexed-published and venue-listed records provisional until confirmed. Exclude retractions. For catalog changes follow scripts/published_library.py and verify both registry records against their OpenAlex ID and landing URL. A review decision alone does not update the catalog.
