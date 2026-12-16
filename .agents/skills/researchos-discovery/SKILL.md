---
name: researchos-discovery
description: Rank ResearchOS research areas by publication volume and list conference papers by date and topic from the local SQL inventory. Use for six-month coverage reports and identifying missing venue data.
---

Run from the repository root. Use `python3 scripts/inventory.py sync` to refresh the local inventory from the checked-in catalog. For an existing inventory use `python3 scripts/inventory.py report` to read JSON. To reproduce a historical view use `python3 scripts/inventory.py --as-of YYYY-MM-DD report`.

Read snapshot, start and end before describing coverage. The default end is the snapshot date. For a request relative to today supply today's date and flag any uncovered interval. Rank by areas[].publications. Each publication can contribute to several areas. Use publications filtered to kind Proceedings for conference coverage. Group by venue and list published dates, topics and source URLs. Preserve workshop and findings distinctions. Never infer an event date, deadline or acceptance date from published.

This snapshot measures publication volume in a selected sample. For current or comprehensive venue discovery check official proceedings and conference sites separately, cite the sources and identify missing venues. Label any additional candidates separately until publication evidence has been reviewed. Do not infer growth from a single window.
