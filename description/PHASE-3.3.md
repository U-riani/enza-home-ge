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

## 3.3.2A: additive database foundation and reviewed barcode backfill

Migration 0058 adds nullable text artic and grouping_code, nonunique indexes, and a restricted transition view. It does not change any existing data. Existing SKU remains for compatibility and the existing barcode uniqueness rule remains in force. Run the audit first and apply 0058 locally only.

```powershell
npx supabase migration up --local
node --test tests/audit-product-identifiers.test.mjs tests/prepare-product-identity.test.mjs
npm run test:component-db
npm run audit:product-identifiers
npm run prepare:product-identity
```

The plan reports classified rows and a SHA-256 fingerprint. Only missing barcodes with a unique exact ERP barcode match, no Artic match, no cross-product collision, no conflicting technical ERP link and no whitespace ambiguity are eligible. All other rows are left as-is; Artic and grouping candidates are informational only. Review the actual plan before any apply. After explicit review the operator may run `node scripts/prepare-product-identity.mjs --apply --plan=REVIEWED_SHA256` using the actual printed fingerprint. The command verifies the unchanged plan under locks, backfills only eligible null barcodes, and records the changes atomically in audit_log. It never changes SKU, existing barcodes, Artic, grouping code, UUIDs, URLs, prices or compositions. No hosted connections. Remaining identity conflicts and API/import cutover are subsequent steps. Do not run this apply command until the audit and plan have been reviewed.

## 3.3.3A: UUID-based business identity API

The local pilot backfill was confirmed for six products; 17 unmatched products and two existing differing barcodes remain preserved. Migration 0059 introduces service-role read/update RPCs using the stable UUID and exact barcode lookup (no legacy SKU or Artic fallback). The staff-only endpoint `/api/admin/products/identity` accepts GET by product_id or barcode, and POST with product_id, expected and codes (each exactly barcode, artic, grouping_code) plus x-product-identity: 1. Updates compare all three previous values atomically and audit changed fields. New endpoint is loopback-only. Explicit null is supported; barcode uniqueness and temporary legacy-key collision protection are enforced. Artic and grouping_code are not unique. No existing routes are removed; no automatic code changes or composition approvals. Next integrate the admin editor and migrate other callers in stages. Run `npx supabase migration up --local`, `npm run typecheck`, `npx tsx --tsconfig tsconfig.json tests/product-identity.test.ts`, and `npm run test:component-db`.

## 3.3.4A: commercial codes in main admin product editor and finder

The main product detail header and ERP mapping summary show real barcode and Artic rather than SKU. The basic information tab includes a UUID-addressed three-code editor with explicit clear, save, reload, stale-write conflict handling and confirmation for changing the barcode. Product list displays barcode, Artic and grouping code, and its search includes these codes while retaining legacy SKU search internally for the transition. Unassigned codes are never fabricated from SKU. Existing routes, image links, variants, import/export templates and order references are unchanged; those remain separate migration tasks. No new SQL migration is needed after 0059. Run `npm run typecheck`, `npx tsx --tsconfig tsconfig.json tests/product-identity.test.ts`, `npx tsx --tsconfig tsconfig.json tests/product-finder.test.ts`, and manually verify the main product list/editor. The new API is local-only; no direct ERP access.

## 3.3.5A — Product Master barcode-first import

Migration 0060 and new template use Barcode as the sole identity; Artic and Grouping Code are independent optional updates. Legacy header aliases are refused. New products are hidden; existing unresolved legacy-key collisions block preview until assigned in the editor. The existing preview/apply and storage workflow is preserved, with storage matching by barcode on new batches and stale identity checks. Legacy SKU is resolved internally for compatibility, not supplied in new workbooks. APEX link is no longer imported by this workbook. Blank optional cells preserve data. Barcode length is temporarily limited to 60 characters by the existing Product Master pipeline. Old staged batches must be cancelled and uploaded with the new template. Local-only new upload/apply routes. Pricing, bulk, photo imports and export remain pending; do not treat their legacy columns as new barcode semantics yet. Run migration, typecheck, test:master-storage and test:component-db.

### Local workbook smoke tests

The test-product generator now uses the barcode-first template. Run `npx tsx --tsconfig tsconfig.json scripts/make-test-product.ts` for two valid hidden test products, or add `--duplicate` / `--bad-category` to generate separate negative-case workbooks. The optional positional output filename is preserved. The script validates the parsed fixture rows and writes an Excel file only; it does not import or connect to a database. The duplicate workbook should be rejected before staging; the bad-category workbook should show an invalid row in preview. Repeated valid uploads update matching test barcodes instead of creating new duplicates.

## 3.3.5A.1 — One commercial product per Artic in Product Master

The earlier nonunique Artic rule is superseded for new Product Master imports: identical nonempty Artic means one commercial product, not variants. Repeat the explicit finished-product barcode and Artic on each component row; add Component Barcode and Required Quantity. First row holds commercial metadata; subsequent rows may leave metadata blank or repeat identical values. Standalone rows leave component columns blank. Old workbooks with distinct barcodes sharing an Artic are refused. Existing products with conflicting Artic block preview, including hidden ones; review and retire obsolete listings explicitly, preserving UUIDs, photos and order history. No automatic merge or deletion. Component rows must resolve uniquely to current ERP items by exact barcode and same internal_code; quantities are explicit 1–10000. Import preserves the existing approved composition, stores a draft only, and refuses publication through this import; hide an existing visible product explicitly before composition cutover. Draft and ERP snapshot are rechecked at apply. Existing stock and checkout remain unchanged; publishing composite products safely is still pending availability cutover. Old staged batches must be cancelled. Migration 0061, typecheck, test:master-storage and test:component-db. Other edit APIs and historical rows are not retroactively constrained by Artic uniqueness.

## 3.3.5A.2 — Product family / variant / component contract and workbook

Supersedes the previous one-Artic-one-commercial-barcode restriction. Existing products rows represent sellable variants, each with unique barcode, UUID, price and composition. Existing variant_group is the website family key; shared nonempty Artic across variants requires the same explicit group. No new family table yet; shared workbook metadata is copied into variant rows. Artic is an ERP-related grouping/suggestion, not proof of physical compatibility. Component barcode must resolve to exactly one source-present ERP item; differing internal_code is included in the preview for explicit review, not rejected. Missing/ambiguous/unverified component remains a hard error with the actual component barcode. Commercial and physical codes remain separate. Approved BOM versions are unchanged. No new automatic publication or checkout behavior.

The downloadable Product Master workbook has Products, Variants, Components sheets. Two illustrative families (bed with two variants; table with one variant and four legs) demonstrate the joins. EXAMPLE- identifiers are reserved; replace all references or delete sample rows. One-sheet legacy template remains supported; multiple-sheet legacy concatenation is refused. Existing standalone duplicate products are not modified. New family-centric admin editor and public display/availability cutover remain subsequent work. Cancel pending old import previews before re-upload. Local migration 0062 only. Test typecheck, test:master-storage, test:component-db.

Artic may be blank when components are explicitly identified and quantified; no artificial Artic is required for ERP items without internal_code. Shared metadata is copied only into the variants included in the workbook. The family-centric editor and shared metadata propagation to omitted variants are not implemented yet.

### Product Master validation diagnostics

Three-sheet workbooks retain their original sheet, row and column coordinates before joining. Invalid identifiers, missing values, duplicate references, component quantities, flag and supported text length errors report the first offending cell and its value; duplicate errors include the first occurrence. Missing headers identify the sheet and required header (there is no existing cell to report). Client preflight and server grouping share validation; the client maps structured staging errors and known ERP/preview database errors back to source cells. Unattributed database/transport errors retain their message rather than inventing a cell. Legacy one-sheet imports retain field coordinates for grouping validation. No migration required.

### Local import-ready Product Master template

On loopback Supabase (localhost/127.0.0.1:54321) the existing download button now produces an import-ready test workbook with two families, three hidden TEST-TEMPLATE variants and four real ERP barcode references verified in the local audit. Website Artic is intentionally blank to avoid conflicts with existing assigned groups; the known ERP Artic appears in ignored note columns. FORTUNA dimensions and exact AR differences are not assumed. The earlier TEST-FORTUNA and TEST-PEDIC identities are not reused. Repeated import of the new file updates the same test identities after preview. On nonlocal environments, the previous EXAMPLE- reference template remains non-importable. All ERP and composition checks still apply; no automatic approval or publication. Empty/example-only uploads now give a clear explanation. No migration required.

### Unified catalogue workspace (local)

One Products navigation entry now hosts family-grouped filtered listing, manual creation, Excel preview/import and history. Legacy Product Master redirects to the import view; old SKU bulk updater and grouping tools are retained under advanced tools. Manual creation builds the same validated MasterRows as Excel, selects ERP items from the existing browser, requires explicit quantities and refuses updates of existing commercial barcodes at preview. New variants are hidden, compositions drafts only. Existing variant editor and approved versions are retained; adding another variant can prefill its explicit family. Default local template is one sheet, advanced three-sheet format remains supported. Shared information is still copied to variant rows; existing edits are per variant, not family-wide. Storefront keeps two real variant axes, discloses the actual other axis on sparse combinations and provides a direct fallback when axes cannot address all siblings; legacy duplicate cards are not forcibly collapsed. No migration or automatic approval/publication. Checkout/stock cutover still pending.

The import screen also offers an exact ERP-barcode check (read-only) before upload. A grouped storefront variant uses its own colour for cart/order selection rather than a decorative swatch. A single available size or colour is displayed without a fake choice. Manual creation requires at least one selected ERP component and rejects indistinguishable size/colour pairs within the new form; existing legacy pairs remain visible via fallback. No changes to existing stock/order rules.

Ordinary product editor text overrides are now saved in one update after validating the complete patch. The expected product updated_at is compared and included in the conditional PATCH; stale edits are refused. Imported values and restore actions remain available under details. Audit records use the existing best-effort audit helper. No schema change.
