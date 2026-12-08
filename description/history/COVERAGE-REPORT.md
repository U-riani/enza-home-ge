> Historical record from the original implementation; not a current deployment or readiness statement.

# PHASE 2 + PHASE 3 — UNIFIED PRODUCT MASTER & IDENTIFIER MATCHING
ENZA HOME GEORGIA · read-only · 2026-09-22
Nothing published, deployed, imported or deleted. No production price, inventory or product was modified.

## What changed in approach

Catalogue membership and Georgian availability are now modelled as two independent axes, per your clarification. No product is excluded for lacking an image, a price or stock.

I also corrected the discovery method. `robots.txt` on enzahome.com.tr disallows `/list/` and `search_text`, which is what my earlier article-by-article probe used. I abandoned that path and used the sitemap the site publishes for this purpose — `sitemap-products-1.xml`. It is both permitted and far better: **every product URL ends in the SKU**, so identity is exact with zero fuzzy matching.

## Turkish catalogue discovery

2,496 product URLs, 2,496 unique SKUs extracted cleanly, zero unparseable. 2,492 pages crawled successfully (4 network errors), yielding 5,337 full-resolution image URLs plus names, breadcrumb categories, colours, descriptions and detail text from embedded JSON-LD and the page's own attribute payload.

## Section 9 — full coverage audit

| | Metric | Count |
|---|---|---:|
| A | Turkish Enza products discovered | 2,492 |
| B | Georgian products | 2,773 |
| C | Matched between them (exact SKU) | 910 |
| D | Turkish products not in Georgian files | 1,582 |
| E | Georgian products not found on Turkish site | 1,863 |
| F | Verified image, Georgian source | 633 |
| G | Verified image, Turkish source | 2,051 |
| H | No verified image anywhere | 1,671 |
| I | With Georgian price | 2,262 |
| J | Without Georgian price | 2,093 |
| K | In Georgian stock | 1,450 |
| L | Orderable MTS/MTO | 1,436 |
| M | No Georgian availability information | 892 |

## Final table

| Status | Products |
|---|---:|
| Full data + image + Georgian availability | 576 |
| Full data + Turkish official image | 474 |
| Product exists, image missing | 1,671 |
| Product exists, price missing | 2,093 |
| Product exists, availability missing | 892 |
| Source-only / uncertain | 1,582 |
| **Total combined master** | **4,355** |

## Headline totals

| | |
|---|---:|
| Total Turkish catalogue | 2,492 |
| Total Georgian catalogue | 2,773 |
| **Total combined master** | **4,355** |
| Total with verified image | **2,684 (62%)** |
| Total without image | 1,671 (38%) |
| Total with Georgian price | 2,262 |
| Total in Georgian stock | 1,450 |
| Total orderable MTS/MTO | 1,436 |
| Total without Georgian availability | 892 |

## Image recovery — the systematic answer

Image coverage moved from 1,045 to **2,684**. The Turkish site contributed 2,051 products' imagery, and 2,301 products now carry a multi-image gallery rather than a single photo.

**1,671 products still need an official image source.**

Every one of those 1,671 was checked against all three available sources — the new image Excel, our existing site assets, and the Turkish product page — and all three came back empty for all 1,671. They are not a scraping failure; they are Georgian-assortment products that do not exist on the Turkish website's sitemap at all.

Notably, **every Turkish-only product has an image.** The entire gap sits inside the Georgian assortment, concentrated in Textile (310), Nevresim Grubu (168), Modular (100), Yetişkin Yatak (97) and Döşemeli (95). 995 of the 1,671 are physically in stock in Georgia right now.

So the answer to whether another Akinon export is needed is: **yes, but a precisely scoped one** — 1,671 SKUs, listed in datasets/MISSING-IMAGES.csv, not a blanket re-export.

## Georgian availability distribution (all 4,355)

| Status | Products |
|---|---:|
| IN_STOCK | 1,450 |
| ORDERABLE_MTO | 1,225 |
| ORDERABLE_MTS | 211 |
| NOT_CURRENTLY_AVAILABLE | 577 |
| UNKNOWN | 892 |

The 892 UNKNOWN are Turkish-catalogue products absent from both the Georgian files and the YB&EH price list, so no orderability can be asserted for them. They remain in the catalogue as SOURCE_ONLY.

## Deliverables

- **datasets/COMBINED-MASTER.csv** — 4,355 products, 40 columns, every field carrying its source and status
- **datasets/MISSING-IMAGES.csv** — the 1,671 SKUs that need an official image, with sources checked
- **datasets/CONFLICTS.csv** — 183 cross-file conflicts, 44 needing owner decisions
- **SOURCE-MAP.md** — Phase 1 source inventory

## Status

**NOT READY — ISSUES REMAIN** (expected at this stage; Phases 4–13 not yet run)

Outstanding before production: 44 conflicts need owner decisions; 1,671 images need an official source; Georgian translation (Phase 5) has not been performed — the master currently holds Turkish and English source text; frontend has not been rearchitected for the full catalogue.
