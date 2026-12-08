> Historical record from the original implementation; not a current deployment or readiness statement.

# PHASE 6 — PRODUCT CONTENT & MEDIA COMPLETION
ENZA HOME GEORGIA · read-only · 2026-09-23
No product published, no live price or inventory changed, no production image replaced, no URL changed, nothing deployed. All 4,355 master products retained.

## ⚠️ CRITICAL — item 12: the live site is exposing unconfirmed prices

You asked me to search the codebase for any fallback that could expose old hardcoded catalogue prices. **It exists, it is live, and it is not a narrow edge case.**

`src/lib/pricing.ts:73` — `priceFor()` falls back to the `PRODUCTS` catalogue figure and returns `published: false`:

```
return FALLBACK.get(sku) ?? { price: 0, oldPrice: null, currency: CURRENCY, published: false };
```

The flag is correct. **Almost nothing reads it.**

| Render site | Gates on `published`? |
|---|---|
| `src/components/product/ProductCard.tsx:45` | **no** |
| `src/components/product/ProductBuyBox.tsx:25` | **no** |
| `src/components/home/FeaturedProductSlider.tsx:33` | **no** |
| `src/lib/store.tsx` (basket) | yes |

Four places bypass the resolver entirely and read `product.price` directly:

- `src/components/layout/SearchOverlay.tsx:134` — `priceMap[p.sku]?.price ?? p.price`
- `src/components/product/OrderRequestModal.tsx:99` — `priceMap[product.sku]?.price ?? product.price`
- `src/lib/store.tsx:122` — `priceMap[product.sku]?.price ?? product.price`
- `src/components/admin/DatasetManager.tsx:89` — admin preview only, acceptable

`src/app/outlet/page.tsx:24` and `src/app/campaigns/[slug]/page.tsx:27` additionally compute **discount badges** from the fallback `oldPrice`, so the storefront is presenting fabricated discounts on prices nobody confirmed.

**Effect:** all 457 legacy products, and every product without an official Georgian price, currently display an unconfirmed figure as though it were official — on cards, on product pages, in search, in the order modal, and in the basket. Clearing the prices in the master does **not** fix this, because the fallback reads `src/data/products.ts`, not the master.

I did not change any of it — Phase 6 is read-only and you said not to touch the storefront. This is the single highest-priority blocker and needs its own change.

## 2. Images — exhaustive re-resolution

Every one of the 1,671 was re-checked against all eight sources you listed.

| Source | Recovered |
|---|---:|
| Existing Georgian site assets | 0 |
| Existing Akinon mappings | 0 |
| New image Excel | 0 |
| Turkish official product page | 0 |
| Turkish JSON-LD | 0 |
| Turkish image URLs | 0 |
| Local/CDN assets | 0 (`public/` holds no product imagery) |
| Older Georgian source files | 0 |

**Zero recoverable. The sources are genuinely exhausted.** An external export is now the only path. Nothing substituted, nothing invented.

| Image Priority | Products |
|---|---:|
| P0 — in Georgian stock | 995 |
| P1 — orderable MTS/MTO | 348 |
| P2 — Georgian assortment, no stock | 328 |
| P3 — catalogue-only | 0 |

Every catalogue-only product already has imagery, so the whole gap sits inside the Georgian assortment. datasets/MISSING-IMAGES.csv carries all 17 requested columns per SKU.

**Galleries:** 2,301 products hold a multi-image gallery, deduplicated, never mixed across SKUs.

## 5. Descriptions — second coverage audit found a missed source

Phase 5 drew descriptions only from the Turkish product pages. **The Desc Excel had never been used as a source.** Auditing it added descriptions for 75 products (70 Georgian assortment), 60 new distinct texts.

I translated all 56 needed by the Georgian assortment. Total Georgian descriptions rose **1,525 → 1,596**.

| Status | Products |
|---|---:|
| TRANSLATED | 1,596 |
| PENDING_TRANSLATION | 884 — catalogue-only, not customer-orderable |
| DESCRIPTION_MISSING | 1,875 — no source in any file |

No filler was generated. Nothing was written that the source does not state.

## 7. Specifications

794 products carry verified specifications (spec-field counts recorded per product); 2,571 carry dimensions. Numerical values are carried through unchanged and no unit was converted. Where the source says `200 x 100 x 80 cm`, the master says exactly that.

## 8. Video — my earlier "zero" was wrong

Phase 5 reported no Turkish video. That was a **detection bug**: my regex matched `vimeo.com/<digits>` and therefore missed `player.vimeo.com/video/<id>`, which is the form the site actually uses. I re-crawled all 2,492 pages.

| Source | Videos |
|---|---:|
| Existing site records (Vimeo) | 133 |
| Turkish product pages | 310 |
| **Total attached (deduplicated)** | **328** |
| VIDEO_STATUS = MISSING | 4,027 |

195 videos were recovered that Phase 5 would have discarded. Each is bound to its exact SKU. No URL invented.

## 9–10. Completeness and implementation groups

An 11-point completeness score is stored for internal QA only; it is never exposed to customers and never removes a product from the master.

| Group | Products |
|---|---:|
| P0 — stock + price + image | 452 |
| P1 — stock + orderable + image | 2 |
| P2 — assortment + orderable, content incomplete | 1,452 |
| P3 — assortment, no current stock | 867 |
| P4 — catalogue-only / commercial status unknown | 1,582 |

## 14. Final data audit

| | |
|---|---:|
| **TOTAL MASTER** | **4,355** |
| Georgian assortment | 2,773 |
| Catalogue only | 1,582 |
| Needs confirmation | 700 |
| **Images** — verified / missing / multi-image | 2,684 / 1,671 / 2,301 |
| **Content** — names | 4,002 |
| descriptions (Georgian) | 1,596 |
| specifications | 794 |
| dimensions | 2,571 |
| videos | 328 |
| **Commercial** — official price / missing-unconfirmed | 2,262 / 2,093 |
| in stock | 1,450 |
| MTS / MTO | 327 / 1,544 |
| unknown availability | 1,582 |

### Readiness

| | |
|---|---:|
| Ready for full customer-facing presentation | **629** |
| Missing only image | 1 |
| Missing only price | 966 |
| Missing only description | 11 |
| Missing multiple critical fields | 2,748 |

All 629 ready products are Georgian assortment; 566 of them can show an order button. They are exported to datasets/READY-TO-IMPORT.csv.

## Remaining blockers, in priority order

1. **The price fallback is live.** Unconfirmed prices and fabricated discount badges are showing on the public site right now. Needs a storefront change you have not yet authorised.
2. **1,671 official images** — all sources exhausted; 995 of them are in stock today. Scoped list ready.
3. **1,582 products need Georgian commercial confirmation** before they could ever be orderable.
4. **966 products are complete except for price** — the single largest readiness blocker after images.
5. **1,875 products have no description source anywhere**; 884 catalogue-only remain untranslated by decision.
6. **4,027 products have no video.** 328 recovered is the true ceiling from available sources.

Stopping here as instructed. No frontend redesign, no checkout work, nothing published.
