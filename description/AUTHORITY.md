> **Current product-code contract:** [Phase 3.3](PHASE-3.3.md) supersedes the historical SKU identity rule below. Do not apply historical SKU aliases or zero-stripping to the new business codes.

> Original field-level authority decisions. Historical filenames and figures are retained for provenance; verify current implementation and approved business rules before changing data.

# SOURCE AUTHORITY MATRIX
ENZA HOME GEORGIA · field-level source of truth · established Phase 4, 2026-09-22

When two sources disagree, the **Authority** column wins. Lower-ranked sources may fill a field only when the authority is silent. No field is ever merged from two sources simultaneously.

| Field | Authority | Fallback | Never use |
|---|---|---|---|
| Product identity (SKU) | `არტიკული` / `Item ID` / `ITEM_ID` / image-file `sku` / trailing number in Turkish URL — one namespace, zero-stripped | none | `Malzeme Kodu`, `base_code`, product name |
| SAP / ERP code | `შიდა კოდი` = `Malzeme Kodu` = `SAP_MALZEME_KOD` | — | as a join key |
| Georgian price | `(Enza Stock) 03.09.2026.xlsx` main sheet, `ფასდაკლებული ფასი` | none — else PRICE_STATUS = MISSING | Shipment sheets; `საბითუმო ფასი`; TRY→GEL conversion |
| Georgian old price | same file, `საწყისი ღირებულება` | none | `საბითუმო ფასი` |
| Discount % | **computed** `(old − new) / old` | — | the file's own `%` column (disagrees on 45 rows) |
| Georgian inventory (onHand) | `Enza Home live stock 03.09.xlsx`, SUM(`live ნაშთი`) across all warehouses | none — else UNKNOWN | absence of a row ≠ zero |
| Reserved | same file, SUM(`რეზერვი`) across all warehouses | none | single-warehouse reserve |
| Sellable | computed `onHand − reserved`, floored at 0, aggregated by barcode **before** subtraction | — | per-warehouse subtraction |
| MTS / MTO | `YB&EH updated price list aug.xlsx`, `MTO/MTS` column | none — else UNKNOWN | inferring from price or stock |
| Discontinued (KK) | `YB&EH`, `Ürün Durumu` = KK | — | — |
| Dimensions / weight | `YB&EH` (Genişlik/Derinlik/Yükseklik/Ağırlık) | `Enza Global Yeni Spec` | Turkish page text |
| Specifications | `Enza Global Yeni Spec - Kopya.xlsx` | verified Turkish product page attributes | invention |
| Description | `Enza Global Yeni Desc.xlsx` | Turkish product page JSON-LD + `integration_item_long_desc` | invention; marketing claims not in source |
| Product images | 1. existing verified site asset · 2. official Turkish product page · 3. `Enza Home Ürün Görselleri[31].xls` | — | Google/marketplace/competitor/AI images; another SKU's image; `base_code` sibling's image |
| Category / subcategory | `YB&EH` (manufacturer master) | Georgian price file `ჯგუფი`/`ქვე-ჯგუფი`; Turkish breadcrumb | live-stock category (least reliable — lost 6 of 6 disputes) |
| Collection | `YB&EH` `Koleksiyon` | Georgian price file `სახელი` | — |
| Product name (source) | Georgian price file `დასახელება` | `YB&EH` English description; Turkish page `name` | live-stock `დასახელება` (stale labels — see SKU 1357470) |
| Georgian display name | **generated** in Phase 5 from the authoritative source name; original retained alongside | — | machine-literal translation of model names |
| Georgian assortment status | presence in a Georgian source (price / stock / shipment / currently-published site) | — | presence on the Turkish site |
| Orderability | Georgian assortment **AND** MTS/MTO | — | Turkish site availability |

## The owner outranks every source above

Established 2026-11-12, with migration `0031`. A decision taken by hand in the
admin panel beats every file in the table, and it is stored where no importer
writes so that it keeps beating them:

| Decision | Where it lives | What it overrides | Read as |
|---|---|---|---|
| Text (name, subtitle, description, brand, material, colour, size, badge, SEO) | `products.admin_overrides` | the Excel Product Master | `applyOverrides()` in `assemble()` |
| Which category a product is in | `products.admin_category_id` | `category_id` from the Product Master | `products.effective_category_id` (generated) |
| Which subcategories | `products.admin_subcategory_slugs` | `subcategory_slugs` | `products.effective_subcategory_slugs` (generated) |
| The main photograph | `products.admin_image_url` | the first row of `product_images` | `withAdminImage()` in `assemble()` |
| The category tree itself | `product_categories` | `src/data/catalog.ts`, which is now only the fallback | `categoryTree()` in `lib/taxonomy.ts` |

🔴 **Never filter the catalogue by `products.category_id` or
`subcategory_slugs`.** Those are what the spreadsheet last said; the site reads
the `effective_*` columns, and mixing the two puts a moved product in two
categories at once. `tests/effective-category.sh` enforces this.

Restoring is always one click: clearing the admin column makes the product
follow its source again, and the previous value was never destroyed.

🔴 **Moving a CATEGORY writes those same columns for every product inside it**
(`move_category`, migration `0033`, added 2026-11-14). It has to: a product's
`category_id` always names a TOP-LEVEL category and its subcategory membership
is a slug array, so a category whose `parent_id` changed on its own would leave
its products pointing at a place the storefront can no longer draw — a
top-level category moved under another takes its products into a row that is
not top-level, and a subcategory moved to a new parent leaves them behind. So
the move rewrites `admin_category_id` (and, where the level changes,
`admin_subcategory_slugs`) for all of them, in the same transaction.

The consequence is the one this table already describes, applied to a group
rather than to one product: those products now outrank the spreadsheet for
good. The panel says how many will travel before it does it, and the move is
undone by moving the category back — the products follow it again.

## Why live stock loses name and category disputes

It won 0 of 21 adjudicated name conflicts and 0 of 6 category conflicts. Worked example, SKU **1357470**: live stock calls it `GRAVITY ARMCHAIR 2005 K2 GK:10306 BROWN-ANTHRACITE AR:209`; the Georgian price file and the manufacturer master both call it `MAYFAIR NEW ARMCHAIR` with the identical technical suffix, the identical SAP code `55554005290003`, the identical 1999 baseline, and collection `Mayfair Yeni`. The live-stock label is stale. It remains authoritative for quantities only.
