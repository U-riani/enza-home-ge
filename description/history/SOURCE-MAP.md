> Historical record from the original implementation; not a current deployment or readiness statement.

# PHASE 1 — FULL SOURCE INVENTORY
ENZA HOME GEORGIA · master catalogue migration · read-only audit
Date: 2026-09-22 · Nothing was modified, imported, published or deployed.

## 1. Files inspected (all six, none skipped)

| # | File | Format | Sheets | Data rows | Role |
|---|---|---|---|---|---|
| 1 | (Enza Stock) 03.09.2026.xlsx | xlsx | 4 | 2,263 main + 3×1,561 shipment | **Official Georgian pricing** |
| 2 | Enza Home live stock 03.09.xlsx | xlsx | 1 | 2,594 warehouse lines | **Georgian physical inventory** |
| 3 | YB&EH updated price list aug.xlsx | xlsx | 3 | 13,062 active + 19,546 discontinued + 2 bags | **MTS/MTO, dimensions, categories** |
| 4 | Enza Home Ürün Görselleri[31].xls | xls (OLE2) | 1 | 1,440 | **Official Akinon image URLs** — new |
| 5 | Enza Global Yeni Spec - Kopya.xlsx | xlsx | 1 | 984 × 134 cols | **Specifications** — new |
| 6 | Enza Global Yeni Desc.xlsx | xlsx | 1 | 984 × 24 cols | **Descriptions** — new |

## 2. Identifier namespaces — proven, not assumed

Two distinct namespaces exist. They must never be joined to each other.

**Namespace A — the product identity key.** All of these are the same number:
`არტიკული` (pricing) = `შტრიხკოდი` (live stock) = `Item ID` (price list) = `ITEM_ID` (spec/desc) = `sku` (image file)

Proof: 955 of the 1,440 image-file SKUs resolve inside the 32,578 Item IDs of the price list; spec `BASE_KOD` is literally `ENZ` + `ITEM_ID`. Normalisation required: strip leading zeros, strip Excel `.0` float artefacts, digits only.

**Namespace B — the SAP/ERP material code.** `შიდა კოდი` = `Malzeme Kodu` = `MALZEME` = `SAP_MALZEME_KOD`. Carried as a data field only. It is **not** used for joins.

`base_code` in the image file is a *variant family* key (Fiore sofa in five fabrics shares `ENZ1352818` but each colour has its own SKU and its own image). Joining on it would assign the wrong colour's photo, so it is not used for image matching.

## 3. Field → source map

| Field | Primary source | Coverage of the 2,773 Georgian products |
|---|---|---|
| article / sku | files 1,2,3 | 2,773 (100%) |
| internal SAP code | files 2,3,5 | 2,024 |
| product name (EN/TR) | files 1,2,3 | 2,773 |
| category / subcategory | files 1,2,3 | 2,773 |
| collection | files 1,3 | 2,773 |
| size | files 1,2 | 2,773 |
| price / oldPrice | **file 1 only** | 2,262 (81%) |
| onHand / reserved / warehouse | **file 2 only** | 1,509 |
| MTS / MTO / orderability | **file 3 only** | 2,262 |
| width / depth / height / weight | files 3,5 | 1,124 |
| **images** | **file 4** | **571 (20%)** |
| **specifications** | **file 5** | **479 (17%)** |
| **descriptions** | **file 6** | **479 (17%)** |
| video | no source in any file | 0 |

## 4. What the three new files actually deliver

- **Images (file 4):** 1,440 unique SKUs, exactly one image each, zero duplicates, zero blanks. Direct `sku → URL` mapping on Akinon CDN. No fuzzy matching needed anywhere.
  - Matches our Georgian master: **571**. Of those, 438 are products already live on our site; **only 133 are genuinely new coverage.**
  - **472 image SKUs are valid Enza catalogue products that appear in no Georgian price or stock file** — orderable products with photography but no Georgian commercial data.
- **Spec (file 5):** 134 columns, but 60 of them are entirely empty. Genuinely populated: dimensions, colour, materials, fabric, warranty, leg/handle/drawer detail, cushion counts. Language is `DIL = EN` with Turkish values inside many cells.
- **Desc (file 6):** 24 columns, 14 entirely empty. Real content lives in `ITEM_LONG_DESC_TITLE_2` (926), `URUN_DETAY_METIN_1` (602), `URUN_DETAY_METIN_2` (561). No short descriptions, no meta, no banners.

## 5. Conflicts found — see datasets/CONFLICTS.csv (183 rows)

| Type | Count | Disposition |
|---|---|---|
| Product name differs between the two Georgian files | 106 | 84 are truncation only → USE_NEWER; 22 are genuinely different models → NEEDS_CONFIRMATION |
| Stocked in Georgia but absent from the official price file | 54 | PRICE_NOT_AVAILABLE |
| `საბითუმო ფასი` vs `საწყისი ღირებულება` disagree | 16 | NEEDS_CONFIRMATION |
| Category hierarchy disagreement | 6 | NEEDS_CONFIRMATION |
| Discounted price higher than original (art. 1420430) | 1 | DO_NOT_PUBLISH |

The most serious is article **1357470**: the price file calls it `MAYFAIR NEW ARMCHAIR 2005 K2`, the live stock calls it `GRAVITY ARMCHAIR 2005 K2`. Same article, two different model names. Not silently resolved.

The `საბითუმო ფასი` column agrees with `საწყისი ღირებულება` on 1,439 of 1,455 overlapping products (98.9%), confirming it is the pre-discount list price rather than a wholesale cost — but the 16 exceptions are left for the owner.

## 6. The blocking constraint

Image coverage across all available sources, after joining file 4 and the 372 exact article matches recovered from enzahome.com.tr:

| Source | Products |
|---|---|
| Already live on our site | 600 |
| Official Akinon image file | +133 new |
| Turkish-site exact article match | +312 new |
| **Total with a verified image** | **1,045 (37%)** |
| **No image from any source** | **1,728 (62%)** |

Of the 1,450 products physically in Georgian stock, only 484 (33%) have an image. The missing-image set is dominated by Textile (838), Modular (330) and Base (194).

Rule 11 forbids publishing a product page without a verified image, so 1,728 products cannot be published no matter how well the remaining phases are executed.

## 7. Phase 1 verdict

**NOT READY — ISSUES REMAIN**

Blocking, and not solvable from the supplied files:
1. 1,728 products have no image from any available source.
2. 511 products have no official Georgian price.
3. Descriptions and specifications exist for 479 products (17%); the other 2,294 will be DESCRIPTION_MISSING.
4. No video source exists in any file.
5. 44 conflicts require an owner decision.

What can proceed now: **1,045 products** have an image, and 969 of those also have an official price and resolved stock. That is a real, publishable Georgian catalogue — 74% larger than the current 600.
