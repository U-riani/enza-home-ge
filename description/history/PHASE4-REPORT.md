> Historical record from the original implementation; not a current deployment or readiness statement.

# PHASE 4 — CONFLICT RESOLUTION & SOURCE AUTHORITY
ENZA HOME GEORGIA · read-only · 2026-09-22
No publish, no deploy, no production price/inventory/catalogue change. Nothing deleted.

## A. Final conflict report — all 44 resolved from evidence

`datasets/CONFLICT-RESOLUTION.csv` carries SKU, field, both sources, both values, resolution, evidence and status for every one.

| Conflict type | Count | Classification | Resolution |
|---|---:|---|---|
| Price baseline (`საბითუმო` vs `საწყისი`) | 16 | E — commercial information | Price Excel is the sole pricing authority; live-stock `საბითუმო ფასი` is not a pricing source. All 16 yield a plausible discount (0–70%). |
| Product name | 15 | B — truncation / stale label | Manufacturer master (YB&EH) adjudicates; SAP code + technical suffix + baseline price confirm identity in every case. |
| Product name | 7 | C — translation | Same SKU, same baseline price, same model name; sole difference is the product-type word's language. |
| Category | 6 | B/E | Manufacturer master is the category authority. Live stock lost all 6. |

**0 genuine product-identity conflicts remain.**

### SKU 1357470 — resolved, with evidence

| Source | Value |
|---|---|
| Georgian price Excel | `MAYFAIR NEW ARMCHAIR 2005 K2 GK:10306 BROWN-ANTHRACITE AR:209` |
| Georgian live stock | `GRAVITY ARMCHAIR 2005 K2 GK:10306 BROWN-ANTHRACITE AR:209` |
| YB&EH manufacturer master | `MAYFAIR YENI BERJER…` / `MAYFAIR NEW ARMCHAIR 2005 K2 GK:10306 BROWN-ANTHRACITE AR:209`, collection `Mayfair Yeni`, Koltuk/Berjer, status KK, MTO |
| Turkish site | not present |
| Spec / desc / image files | not present |

Both Georgian files carry the **identical SAP material code `55554005290003`**, the identical technical suffix, and the identical 1999 baseline. The manufacturer's own master — the highest authority for product naming — matches the price file exactly. `GRAVITY` is a stale local label in the live-stock export.

**Resolution: MAYFAIR NEW ARMCHAIR.** Status RESOLVED, not NEEDS_CONFIRMATION. The product is discontinued (KK) but holds 2 units across two warehouses, so it stays sellable while that stock lasts.

### The 7 translation conflicts

`Abajur` → table lamp, `Sarkıt` → pendant lamp, `Yan Sehpa` → side table. The live-stock export flattens all of these to a generic `Lighting`, losing information. The price file is more specific and is used. For SKU 830809 the live stock carries richer size/colour detail (`1,40x2,00 … Turquoise`) which is retained as attributes rather than in the name.

### SKU 1420430 — unchanged

`DO_NOT_PUBLISH` retained. Discounted 1000 > original 999. Source number not modified.

## B. Owner decisions

**None of the 44 conflicts requires your input.** All resolved objectively.

Four decisions do remain, but they are commercial-scope questions, not data conflicts — see the end of this report.

## C. Source authority matrix

Documented in **AUTHORITY.md**, committed to the project. Live stock is authoritative for quantities only; it won 0 of 21 name disputes and 0 of 6 category disputes.

## D. Commercial status matrix

Catalogue existence and Georgian sellability are now independent fields: `productExists`, `georgianAssortmentStatus`, `georgianStockStatus`, `orderabilityStatus`, plus a derived `Show Order Button`.

| georgianAssortmentStatus | Products | Meaning |
|---|---:|---|
| GEORGIAN_ASSORTMENT | 2,314 | in the Georgian price file and/or live stock |
| GEORGIAN_ASSORTMENT_LEGACY | 457 | published on our site today, no Georgian Excel backing |
| GEORGIAN_ASSORTMENT_INCOMING | 2 | shipment sheets only |
| NEEDS_CONFIRMATION | 700 | in the manufacturer master, no Georgian evidence |
| TURKISH_SOURCE_ONLY | 882 | Turkish site only |

| orderabilityStatus | Products |
|---|---:|
| ORDERABLE_MTO | 1,544 |
| ORDERABLE_MTS | 327 |
| NOT_CURRENTLY_ORDERABLE | 902 |
| PENDING_GEORGIAN_CONFIRMATION | 1,582 |

**Order button shown on 2,196; hidden on 2,159.** No Turkish-only or unconfirmed product can be ordered.

Your Product A/B/C/D cases all behave correctly. Product D in particular — 1,863 Georgian products are absent from the Turkish sitemap and every one is retained at full assortment status.

## E. Updated master counts

| | |
|---|---:|
| Total master | 4,355 |
| Georgian assortment (incl. legacy + incoming) | 2,773 |
| Turkish source-only | 882 |
| Needs confirmation | 700 |
| In stock | 1,450 |
| MTS | 327 |
| MTO | 1,544 |
| No availability information | 1,582 |
| With Georgian price | 2,262 |
| Without Georgian price | 2,093 |
| With verified image | 2,684 |
| Without verified image | 1,671 |

## Remaining owner decisions (commercial scope, not data conflicts)

1. **457 products are live on the site right now carrying prices that appear in no official Georgian price file.** They predate the Excel sources. Keep them published at those prices, or switch them to PRICE_STATUS = MISSING until the owner confirms?
2. **700 products sit in the manufacturer master with no Georgian evidence.** Orderable from the factory, but no proof Georgia carries them. Treat as Georgian assortment, or keep catalogue-only?
3. **54 products are physically in Georgian stock with no official price.** Show as in-stock without a price, or withhold?
4. **1,671 images still need an official source** — the scoped list is in datasets/MISSING-IMAGES.csv, now including stock, price, MTS/MTO, description and specification status per SKU for the Akinon request.

Stopping here as instructed. Phase 5 translation not started.
