# Phase 3.3 — Product identity refactor

## Approved target contract

Exactly three commercial business codes: **barcode**, **artic**, **grouping_code**. Technical UUID, URL slug, ERP product_id and master_product_id remain separate. Barcode replaces legacy website SKU as the commercial identifier. Artic represents a composition candidate (one or many physical barcodes); administrator-approved component quantities and version history remain authoritative. grouping_code corresponds to ERP secondary_barcode and is reserved for future grouping. No automatic product creation, grouping or approval. All codes are text, preserving leading zeros. Barcode is unique per commercial product when assigned; Artic and grouping_code are not initially unique. Existing commercial barcodes and ERP component barcodes must not be assumed interchangeable.

## 3.3.1: audit before migration

The old database has both products.sku (unique, required) and products.barcode (optional, unique). The old ERP matcher compares sku to ERP barcode, but this is not proof of equality for every row. Excel also interprets Artic and barcode headers as SKU. Never overwrite the existing barcode or drop SKU before resolving conflicts. The historical authority document is superseded for product-code semantics only.

Run from the root on dev-refactor, with the real local website catalogue and Phase 3.2.5 raw ERP source committed:

```powershell
node --test tests/audit-product-identifiers.test.mjs
npm run audit:product-identifiers
```

The audit reads only local PostgreSQL via .env.local, in a repeatable-read read-only transaction. It never contacts hosted Supabase, GTEX, APEX or the ERP server. No files are exported. Share the summary and examples; no credentials are printed. The count of rows requiring review is a union of conflicts, not the sum of its overlapping subcategories. Matching is exact text; surrounding whitespace is flagged, not normalized. No-match rows may be legitimate commercial products, not errors. A match by Artic is not a barcode match. Duplicate ERP barcodes are ambiguous. A unique ERP barcode match can suggest Artic and grouping_code but cannot approve a composition. Sample groups show at most 12 rows each; zero examples are not proof that an omitted category is safe. The report reflects only the imported local catalogue, not necessarily the complete hosted catalogue. The component feed timestamp is informational only.

## Next stages

3.3.2: review real audit, resolve conflicts explicitly, add new fields and implement safe transition from SKU to barcode without changing UUIDs or slugs. 3.3.3–3.3.8: migrate database functions and API lookups, admin and storefront terminology, all Excel imports/exports, image matching, carts and historical order snapshots; validate then retire legacy SKU dependencies. No in-place rename or replacement until data review. Keep Phase 3.2.8 and production checkout/automation paused. Do not run migrations against hosted production.

This commit implements the audit only; application behavior and existing data are unchanged.
