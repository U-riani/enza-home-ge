> Historical record from the original implementation; not a current deployment or readiness statement.

# PHASE 5 — GEORGIAN TRANSLATION & CUSTOMER-FACING CONTENT
ENZA HOME GEORGIA · read-only · 2026-09-23
Nothing published or deployed. No production price, inventory or catalogue changed. No product deleted.

## Phase 4 decisions applied

| Decision | Applied |
|---|---|
| 457 legacy products | `CATALOGUE_STATUS = GEORGIAN_ASSORTMENT_LEGACY`, `PRICE_STATUS = UNCONFIRMED`. Their unconfirmed prices were **cleared from the master** so they cannot be mistaken for official pricing. Products retained. |
| 700 manufacturer-master products | `CATALOGUE_STATUS = CATALOGUE_ONLY`, `GEORGIAN_COMMERCIAL_STATUS = UNKNOWN`, `ORDERABLE = FALSE`, no order button. Retained with their official imagery and content. |
| 54 in-stock, no price | `GEORGIAN_ASSORTMENT = TRUE`, `STOCK_STATUS = IN_STOCK`, `PRICE_STATUS = MISSING`, display „ფასი დასადასტურებელია", order button hidden. |
| 1,671 without images | Retained, `IMAGE_STATUS = IMAGE_MISSING`, `Image Queue = AWAITING_OFFICIAL_IMAGE`. datasets/MISSING-IMAGES.csv is the acquisition queue. |

Seven independent dimensions are now carried per product and never collapsed: `productExists`, `georgianAssortmentStatus`, `georgianStockStatus`, `orderabilityStatus`, `PRICE_STATUS`, `IMAGE_STATUS`, `CATALOGUE_STATUS`. All six of your A–F cases behave as specified. **Order button shown on 1,870; hidden on 2,485.**

## 1–4. Translation coverage

| | Field | Coverage |
|---|---|---|
| 1 | Product names | 4,002 of 4,355 (91%) — **2,642 of 2,773 Georgian assortment (95%)** |
| 2 | Categories | 4,002 (91%), 64 terms, **0 untranslated** |
| 3 | Subcategories | 3,288 (75%), 185 terms, **0 untranslated** |
| 4 | Colours | 2,206 of 2,219 present (99%) |
| 5 | Descriptions | **1,525 products** |
| 8 | Specifications | 794 products; 51 spec labels translated via dictionary |

Names are composed, not machine-translated: `MODEL` + size class + translated product type + attribute + dimensions + colour. Model and collection names are preserved verbatim, per your instruction.

> `1667970` VILNAWASHED WOOL PILLOW 1000 GR → **VILNAWASHED ბალიში 50x70**
> `70106` Dacron Hollofil Allerban → **DACRON HOLLOFIL ALLERBAN ბალიში სპეციალური 50x70**
> `734347` Mistral → **MISTRAL კარადა 222x221 კაკლისფერი**

A defect found and fixed mid-pass: ten subcategories (`Basic`, `Sandıklı`, `Özellikli`, `Standart`…) are **attributes, not product types**. Using them as the noun produced nonsense like „TERRA სარეცხი ყუთით" with no object. They are now a separate `modifier_subcategory` class that appends to a category-derived noun: „TERRA ბაზა თავსაყრდენით სარეცხი ყუთით".

## 5–7. Descriptions

**All 548 distinct Turkish descriptions in the Georgian assortment are translated — 907 of 907 products (100%).** Because the same texts recur on catalogue-only products, 1,525 products in total gained a Georgian description.

| Status | Products |
|---|---:|
| TRANSLATED | 1,525 |
| PENDING_TRANSLATION | 955 — all catalogue-only, none customer-facing |
| DESCRIPTION_MISSING | 1,875 — no source exists; nothing invented |

Priority order was followed: official Georgian description → verified Turkish manufacturer description translated → otherwise DESCRIPTION_MISSING. No materials, dimensions, features, certifications, warranties or performance claims were invented. Warranty figures, spring counts, thread densities, gram weights, bulb ratings and dimensions are carried across exactly. The 15 Kalinsta variants were assembled compositionally from their shared template so each variant's drawer count, colour and closing clause stays exact rather than approximated.

## 7. Turkish-text QA — see datasets/TURKISH-QA.csv

Scanned every customer-facing Georgian field across all 4,355 products.

- **Tokens containing Turkish-specific characters (ğ, ş, ı, İ): 0**
- Distinct Latin tokens found: 917. 900 resolve to model names, collection names or brands drawn from the products' own `Collection`/`Brand` fields.
- 17 unclassified, all verified legitimate: Georgian case endings on retained proper nouns (`Enza-სთვის`, `MDF-ზე`, `Home-ის`, `Flexbed-ს`), model names (`COOL&WOOL`, `ANTI-STRESS`, `X-SAS`, `FIVE-Z`), and technical terms (`Flatweave`, `roll-pack`).

**No accidental Turkish customer-facing text. No legitimate brand, model or technical identifier was destroyed.**

## 8. Terminology dictionary — `src/data/i18n/terms.json`

| Group | Terms |
|---|---:|
| category | 64 |
| subcategory | 185 |
| modifier_subcategory | 10 |
| colour | 95 |
| colour_modifier | 11 |
| size_word | 12 |
| dimension_label | 13 |
| spec_label | 51 |
| status_text | 10 |

Includes the three you specified: Abajur → მაგიდის სანათი, Sarkıt → ჩამოსაკიდი სანათი, Yan Sehpa → გვერდითა მაგიდა. Compound colours decompose on `/`, `&` and `-` and recombine with modifiers (`Açık` → ღია, `Koyu` → მუქი), so `Koyu Ceviz/Siyah` becomes „მუქი კაკლისფერი / შავი".

## 9–11. Remaining

| | |
|---|---:|
| 9. Images after integration | 2,684 with (62%) / 1,671 without |
| 10. Requiring image acquisition | 1,671 — datasets/MISSING-IMAGES.csv |
| 11. Requiring commercial confirmation | 1,582 catalogue-only |

## Status

**NOT READY — ISSUES REMAIN.** Expected: Phases 6–13 not yet run.

Outstanding: 1,671 official images; 1,582 products awaiting Georgian commercial confirmation; 955 catalogue-only descriptions untranslated; 1,875 with no description source; no video source exists in any file; frontend not yet rearchitected for the full catalogue.
