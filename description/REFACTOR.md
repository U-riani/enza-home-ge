# Refactor — development baseline

Branch: dev-refactor, based on dev-products. Do not merge to main or deploy this branch until acceptance tests pass.

## Business rules and safe boundary
- A website SKU is a commercial sellable unit; an APEX item is a physical unit.
- A mapping is one or more ERP IDs with positive required quantities. Simple = one component, quantity one. Each variant SKU has its own mapping.
- ERP ID is provisional stable identity pending confirmation of the actual APEX schema. Barcode, article and inner codes are strings; ambiguous matches must be selected explicitly.
- Drafts are not active in stock, pricing, order creation or reservation. No automatic conversion of legacy links.
- For the new engine, plan complete units in the same eligible warehouse, subtract reservations, treat unknown stock as unavailable, aggregate shared component demand. These are conservative proposed defaults, not approved fulfillment policy.
- Keep website selling price independent for now; accounting must approve price allocation before ERP registration of composite orders.
- Keep existing order registration manual and retain the existing APEX document reference. Future snapshots must capture ERP IDs/codes and per-component quantities at purchase, and remain stable through mapping changes.
- Never release a reservation solely on ERP document entry; reconcile against confirmed reflected stock movements. Returns, partial cancellations and order editing must be defined with operations.
- Existing checkout remains unchanged. **Do not publish composite products on the old checkout engine.** Saving a mapping draft does not disable a legacy product or activate a composite.

## Local setup (PowerShell)
Requires Node 22, Docker running, local Supabase CLI and a clean development environment.
```powershell
git fetch origin
git switch dev-refactor
npm ci
# Only if supabase/config.toml does not exist:
npx supabase init
npx supabase start
npx supabase status -o env
```
Copy .env.local.example to .env.local (do not overwrite an existing file without backing it up); set local URL and legacy anon/service-role JWT keys from CLI output. Verify no inherited production environment variables or other env files override or enable external integrations. Use the existing admin:bootstrap command with a new local owner. Never run historical cloud check scripts with production defaults. If migrations fail, report the exact local error rather than skip migrations. Reset only a disposable local database.

## ERP draft test
1. Apply 0043 locally along with earlier migrations. Create/import a test website product using the existing catalogue tooling.
2. Prepare a JSON array from an authorized ERP export; identifiers must be strings. Example:
```json
[{"erp_id":"TEST-001","barcode":"000123","article_code":"TABLE-TOP","inner_code":"001","name":"Test tabletop"}]
```
3. Run `node scripts/import-local-erp-items.mjs ./erp-items.json` (dry run), then repeat with `--apply`. The script rejects non-loopback API URLs and only upserts the draft ERP master. A partial failed batch can be retried; no deletion takes place. Keep actual exports outside the repository.
4. Open Admin → product editor → ERP ბმულები. Search by exact code, select records, set quantities, save and reload. Concurrent saves with an outdated revision must fail. Check audit log and confirm existing checkout is unchanged.
5. Run `npx tsx --tsconfig tsconfig.json tests/component-mapping.test.ts`, `npx tsc --noEmit`, existing tests and build.

## Delivery gates
| Phase | State |
| --- | --- |
| Requirements | Initial assumptions recorded; ERP schema, fulfillment and accounting pending |
| Local development | Example env and runbook; real migration replay pending |
| Data model | Additive ERP master and versioned mapping drafts |
| ERP integration | Local normalized import and exact-code lookup; actual mirror sync pending |
| Architecture | First feature module and repository; other domains not migrated |
| UI | ERP mapping tab uses existing admin primitives; storefront unchanged |
| Commerce | Pure quantity/demand planning functions; transactional stock/checkout, snapshots and reconciliation pending |
| Readiness | Unit tests added; database integration, end-to-end and production checks pending |

Next: verify mirror schema and data, implement component inventory synchronization, then transactionally reserve physical stock, including shared components and same-warehouse fulfillment. Add immutable order component snapshots and ERP breakdown UI, followed by pricing allocation, edit/cancel/return rules and reconciliation. Only then enable composite sales. Refactor storefront, media, remaining modules and deployment in reviewed increments.

## Database acceptance test

On a disposable local database, execute `supabase/tests/erp_component_drafts.sql` using pgAdmin or `psql` connected to the local PostgreSQL port. It tests privilege boundaries, ambiguous identifier matching, revision conflicts, invalid quantity rejection, audit entries, and rollback. It does not test the future transactional stock engine. The fixture is synthetic and the entire test is rolled back.

## Component inventory (0044)
The new inventory is independent of the legacy stock feed. Full snapshot import is atomic, validates IDs and quantities, refuses stale/empty snapshots, keeps historical ERP master IDs, replaces the physical stock set, and disables warehouses absent from the snapshot. Availability preview sums complete units per eligible warehouse and subtracts existing legacy reservations. It is not an ordering guarantee. The previous warehouse allowlist is used in the export; verify it with operations. The 24-hour warning is provisional. Fractional/negative stock rejects the export instead of silently rounding. Only explicit complete snapshots are supported; no delta feeds.

Use a read-only ERP mirror account in .env.erp.local (see historical company mirror configuration below). Run `node scripts/export-erp-component-feed.mjs --inspect` to inspect the real column names. Configure ERP_ARTICLE_COLUMN and ERP_INNER_COLUMN only after verifying their meaning. Create an ignored directory `erp-local-exports` and run `node scripts/export-erp-component-feed.mjs --out=erp-local-exports/snapshot.json`. Output refuses overwrite. Review the full feed, then run `node scripts/import-local-component-feed.mjs erp-local-exports/snapshot.json` for a dry run, followed by `--apply` on the local instance. The example fixture has a fixed historical timestamp: copy it to the ignored export directory and set captured_at to the current UTC timestamp for a new test. Do not import sample data into a non-disposable database. The mapping editor now previews availability for the saved draft by warehouse. Neither the export nor the import is scheduled in production.

## Transactional allocation (0045)
The SQL engine can atomically allocate all required physical quantities for an existing NEW order, snapshot codes and warehouse per order line, and prevent over-allocation across shared components within this engine. It serializes against full component feed imports and locks mapped product rows. It splits whole units between warehouses, never parts of a single unit. A deterministic greedy allocation can conservatively reject feasible mixed baskets; optimize only after business rules are confirmed. A fresh feed (24 hours, provisional) is mandatory. The engine is **database-owner-only**, not exposed to customer checkout or service-role RPC. All new reservations remain open; release, cancellation, returns, legacy cutover, payment lifecycle and ERP deduction reconciliation are not implemented. Do not run it against real orders. The admin order card can display stored test snapshots and copy component rows; historical legacy orders explicitly have no snapshot. The acceptance test at `supabase/tests/component_inventory_allocations.sql` exercises warehouse limits, shared stock, atomic failure and immutable identifiers/quantities; run only against a disposable local database. No live data or orders are required.

## One-command SQL checks

After applying migrations through 0045 on disposable local Supabase, run `npm run test:component-db`. The runner connects only to loopback port 54322, database postgres as postgres, requires the new allocator, and runs both rollback-only SQL files. Set LOCAL_DATABASE_URL in .env.local only if the local database password differs. This command does not run migrations, start Docker or access production. For static checks run `npm run typecheck` and `npm run test:component-mapping` separately.

## ERP mirror schema correction (0046 — supersedes earlier field-name assumptions)
The source is the existing Supabase copy of ERP, not the original APEX database. The mirror's `enza_products.product_id` maps to `erp_items.erp_id`; `barcode` is physical-item code; `internal_code` is the article/full-product grouping candidate; `secondary_barcode` is optional additional grouping; `master_product_id` is another candidate, not a confirmed BOM key. Empty strings normalize to NULL. All identifiers are text. Legacy article_code and inner_code columns remain for compatibility but are no longer used in new imports or snapshots; no speculative backfill. Re-import source data after 0046. Full import marks disappeared records rather than deleting mappings. Existing drafts are never automatically modified.

For historical diagnostics only, restore the archived .env.erp.local (see historical company mirror configuration below) and use the **Supabase mirror** PostgreSQL connection details for a SELECT-only account. No ERP_ARTICLE_COLUMN or ERP_INNER_COLUMN settings are needed. Bundled Supabase public CA is reused; TLS verification stays enabled. `node scripts/export-erp-component-feed.mjs --inspect` checks product, warehouse, stock schema. If the mirror exposes only products, use `node scripts/import-local-erp-items.mjs path.json` then `--apply` to import a complete or partial JSON array exported from enza_products, with product_id/product_name and actual code fields. A product-only import never creates inventory, changes approved mappings, or proves full-snapshot presence. Availability requires the independent full stock feed. For full import use the previous export/import commands with the revised fixture schema. Select a product in Admin → ERP ბმულები, search by identifier, open the exact internal/secondary/master group and choose components and required quantities manually. Group size does not prove product completeness, and a single record may be a part. Production checkout remains legacy; do not sell draft composites.

Run the local database acceptance tests only after applying migration 0046. They now exercise actual identifier names and field-scoped grouping. Older development test snapshots keep their old fields, and are not relabeled as authoritative new identifiers. Real mirror uniqueness, group semantics and stock freshness remain unverified; snapshot capture time indicates when the mirror was read, not when APEX last synchronized.

## Company mirror REST product export
Use the HTTPS Supabase project URL and an authorized read credential in ignored `.env.erp.local`. The exporter reads only that file (not the website's .env.local or inherited credentials). Prefer ERP_SUPABASE_READ_KEY; otherwise it chooses ERP_SUPABASE_ANON_KEY, then ERP_SUPABASE_SERVICE_ROLE_KEY. Set only the intended key, and do not assume an anon key can see every row under RLS. A service-role key is privileged even though this script only sends GET requests. Never place source keys in NEXT_PUBLIC variables.

```powershell
node --test tests/erp-mirror-rest.test.mjs
node scripts/export-erp-products-rest.mjs --inspect
node scripts/export-erp-products-rest.mjs --out=erp-local-exports/enza-products.json
node scripts/import-local-erp-items.mjs erp-local-exports/enza-products.json
node scripts/import-local-erp-items.mjs erp-local-exports/enza-products.json --apply
```

Inspection checks readability and row counts independently for products, warehouses and quantities. Stock table inspection failures need not prevent product export. Export pages by product_id, compare exact visible row counts, reject duplicates and preserve actual identifier strings. Review the group summary; a shared internal_code is a candidate only. REST count checks do not prove absence of concurrent edits or full RLS visibility. Export during a stable source interval. The file is created under the ignored export folder and never overwritten. For a later export choose another filename. Local item import uses the local URL and key, updates the ERP item catalogue only and may commit in batches; repeat after correcting any error. It does not create sellable website products, establish stock, or activate a mapping. The stock snapshot importer continues to require a separately validated full feed; the transactional read-only PostgreSQL export is preferred for that. No scheduled sync is enabled.

The existing repository CSVs under supabase/seed are historical staging data, not a current commercial catalogue backup; load_staging.sql only writes staging tables. Do not promote them automatically. Obtain an authorized catalogue export or create a hidden test website product through the admin panel to verify the ERP mappings first.

## Legacy website catalogue migration — export only
Keep .env.local for the local website and .env.legacy.local for hosted ENZA. The old company ERP mirror configuration (.env.erp.local) is archived and is not needed for the new source synchronization. Configure exactly one LEGACY_SUPABASE_* key alongside LEGACY_SUPABASE_URL, ideally a restricted full-catalogue read credential. An anon key may omit hidden products, inactive categories and historical prices. Compare all counts to exact SQL counts in the source dashboard; do not proceed on discrepancies. Do not share credentials or raw exports containing staff audit metadata.

```powershell
npm run test:legacy-catalogue
node scripts/export-legacy-catalogue.mjs --inspect
node scripts/export-legacy-catalogue.mjs --out=catalogue-01
```

Eight allowlisted catalogue tables are exported intact into legacy-exports/catalogue-01/. The manifest retains the source URLs and all admin/catalogue references, with admin images first and the gallery primary first within the remaining gallery. Paths are planned SKU/SKU_01.webp values, not existing objects. Unsafe SKU paths and invalid URLs are flagged. No image is fetched, converted or uploaded by this phase. Product UUID, slug, SKU, flags and source barcode are not modified. The user's legacy SKU-as-barcode rule will be verified against ERP before writing missing barcodes. The completion report contains counts, image issues and SHA-256 hashes of export files. New export folder names are required for retries. An incomplete folder without a report is not a completed export. No customer, staff, order, secret, payment, inventory, promotion or settings tables are exported. Product metadata can still contain staff attribution; keep exports private. REST pages do not provide a transaction snapshot; export during a stable editing interval. Image reuse rights, controlled storage and final migration rules remain to be confirmed.

## Legacy image download (local files only)
The exporter completed in the operator's environment with 11,870 planned image entries and zero manifest issues. Compare catalogue counts to exact source SQL counts before import. This next script verifies the manifest hash, lists image hosts without network access in inspect mode, and only downloads with explicit authorization. It does not read any environment file or use database credentials. Confirm rights to copy and serve the assets, and review additional hostnames before adding repeated --allow-host flags. The Turkish Akinon CDN is the initial allowed host; redirects are refused and HTTP 429 stops the run. Do not bypass access controls.

```powershell
python scripts/download-legacy-images.py catalogue-01 --inspect
python -m venv .venv-media
.\.venv-media\Scripts\python.exe -m pip install -r scripts/requirements-media.txt
.\.venv-media\Scripts\python.exe -m unittest discover -s tests -p test_legacy_images.py
.\.venv-media\Scripts\python.exe scripts/download-legacy-images.py catalogue-01 --limit 20 --authorized
# Review pilot images and report first; confirm sufficient disk space.
.\.venv-media\Scripts\python.exe scripts/download-legacy-images.py catalogue-01 --all --authorized
```

Original bytes are retained under original-images/, converted images under images/SKU/SKU_01.webp, receipts under image-receipts/. WebP quality 85, maximum 2000x2000 without upscaling, EXIF orientation applied. Animated or unsupported images require review. Each receipt includes checksums; reruns reuse only verified pairs. Run one process per export folder. image-download-report.json describes the latest selected run, not cumulative progress; complete is true only for a successfully verified full manifest. Do not commit these files. Storage upload and URL/path remapping are separate phases; no database writes occur here.

## Product image storage — local pilot
0047 creates a public product-images bucket (WebP only, 4 MiB maximum per object). No public write policies are added; the CLI uses only the local service role credential from .env.local, refuses remote endpoints, and does not read legacy/ERP credentials. Public objects are readable even without a product record, so use only authorized marketing assets. Review any pre-existing broad storage policies before production. Existing product URLs, editorial media, Vercel Blob datasets, and storefront behavior are untouched. Existing image constraints require HTTPS, while the local bucket returns HTTP loopback URLs. A separate path-based catalogue integration will resolve this before importing image relationships; do not bypass HTTPS rules globally.

```powershell
npx supabase migration up --local
npm run test:local-product-images
node scripts/upload-local-product-images.mjs catalogue-01 --limit=20
node scripts/upload-local-product-images.mjs catalogue-01 --limit=20 --apply
# Repeat the same apply command to confirm all 20 are reused.
```

The downloader may continue processing later entries in a different terminal. Only use a completed prefix whose receipt and file already exist. Dry-run verifies the manifest and selected image receipts/hashes without writing to storage. Apply checks the bucket configuration, refuses overwrites, downloads each public object to verify its bytes, and writes a per-run report in the export folder. A mismatch requires manual review; never replace silently. No need to upload all 11,870 to local Storage just to develop the site. Production upload, catalogue import, SKU matching in Excel and switching product rendering to Storage paths remain separate phases.

## Local catalogue pilot and portable image links
0048 adds product_image_storage_links, an RLS-protected per-product mapping from the existing source URL to a verified relative object path. The storefront resolves the link after merging the existing admin and catalogue galleries; unmapped URLs remain unchanged during development. Original URLs and admin edits are preserved. Local loopback HTTP is allowed only for constructing Storage URLs, not in existing catalogue HTTPS columns. The admin raw photo editor still displays original source references; future upload/edit integration remains separate. Apply 0048 before running the updated app.

```powershell
npx supabase migration up --local
npm run test:local-catalogue-pilot
npm run typecheck
node scripts/import-local-catalogue-pilot.mjs catalogue-01 --limit=20
node scripts/import-local-catalogue-pilot.mjs catalogue-01 --limit=20 --apply
```

The pilot uses the first 20 manifest entries and imports only products with complete galleries within that prefix (skips the partial last product). It verifies every selected public Storage object against the receipt and checks export hashes. All categories and price version metadata are copied, but product-specific records are restricted to the selected products, so pricing-version counters are source provenance, not local totals. UUIDs, SKUs, slugs, visibility, and existing barcode values are unchanged. No customer, staff, inventory, orders, or ERP data is imported; no actual purchase testing yet. Only an empty local catalogue (apart from the untouched migration 0040 default Other category) is supported. The importer adopts that one known seed in the transaction using the source category UUID and metadata, preserving all source references. Any other pre-existing categories or catalogue records cause refusal. Foreign key conflicts also roll back. Dry run inserts inside a transaction and rolls back, apply commits once. No automatic reset, deletion or arbitrary overwrite; full import and pilot expansion will require an explicit reconciliation plan. Stop/restart the local dev server after commit to avoid cached empty data. Before final migration reconcile source exact counts and complete image coverage, and re-export after any source changes.

## Expand the development catalogue without reset
Use the offline coverage preview to select a useful prefix (up to 500 image entries). It counts complete product galleries, visible products with active prices and visible multi-product variant groups. No image download or storage check in this preview. Start with 100 entries; increase if coverage is insufficient. Do not assume prefix selection represents the entire catalogue.

```powershell
node scripts/import-local-catalogue-pilot.mjs catalogue-01 --limit=100 --inspect-plan
node scripts/upload-local-product-images.mjs catalogue-01 --limit=100
node scripts/upload-local-product-images.mjs catalogue-01 --limit=100 --apply
node scripts/import-local-catalogue-pilot.mjs catalogue-01 --limit=100 --expand
node scripts/import-local-catalogue-pilot.mjs catalogue-01 --limit=100 --expand --apply
```

The explicit --expand mode supports an existing imported pilot or initial empty catalogue with the migration 0040 seed. Existing products are matched by source UUID, SKU and slug and must have storage links. The category identities and price version identities/statuses must still match the source. Existing products and all their dependent rows are left untouched; only new product records and their dependent rows are inserted. It does not synchronize updates/deletions or restore missing records for existing products. Shared category/price version rows are not overwritten. Conflicts roll back the transaction. Rerunning a successful expansion is a no-op. Existing prices may have changed locally; the offline coverage preview describes source data, not current local edits. No stock/checkout tests are implied.

## Admin bulk product media staging
Open /admin/products/media-bulk via the Products header. This local-only pilot accepts up to 100 already-optimized WebP files, up to 4 MiB each, with SKU_01.webp naming. Preview validates names, sizes, duplicates and exact SKU existence without uploading. Unmatched products require the explicit UI checkbox before upload; this supports images-first imports. The upload API requires catalogue.edit and the local loopback Supabase endpoint, checks WebP container structure (not complete image decoding), refuses overwrite, verifies stored bytes by SHA-256, and reports audit failures separately. Run npm run test:product-media-bulk and npm run typecheck. Existing Vercel upload and gallery publishing remain unchanged. This only stages public marketing assets; matching and publishing newly staged images into galleries, full decoding/normalization, production authorization and cloud support are subsequent work. No database migration required.

## Product Master + Storage galleries
Apply migration 0049 locally, then run npm run test:master-storage, npm run test:product-media-bulk, npm run typecheck and npm run test:component-db. The database acceptance check uses synthetic Storage metadata only, in a rollback transaction; real upload/display still requires a UI smoke test.
Upload optimized WebP images in /admin/products/media-bulk, with exact website SKU and ordinal in the filename. Then open /admin/product-master, choose the new import tab and upload the existing Product Master template (SKU as text; Name for new products). No URL columns are needed. Preview displays matched/missing products and new image paths (first 100 eligible product rows shown). Confirming uses a single database transaction for the product import and native gallery assignments; object metadata changes invalidate the approved plan. Images already linked to legacy or native galleries are excluded. Existing galleries are preserved; native images are appended in ordinal order, at most 12 new per product per import. New products remain hidden; prices stay in the separate pricing workflow. Reimporting SKU-only rows can attach images without editing product data. This is metadata matching, not a fresh content hash check of every object; the staging uploader checks bytes. The previously proposed expanded Excel field set, library-wide matching screen, gallery reordering/deletion of native objects, cloud upload and ERP component matching remain separate work. Do not publish production yet.

## Expanded Product Master (0050)
The existing downloadable Product Master template now includes English name, subtitle, description, colour and badge, Georgian badge, collection, size and explicit variant group. The existing Georgian headers still work; SKU stays exact text. New products require Georgian name; existing products may be updated with SKU only plus selected fields. Blank additional fields leave stored values unchanged. Additional values exceeding their documented limits or variant groups shorter than two characters are invalid; no truncation of the new values. Filled additional fields update the base product columns after confirmation; explicitly supplied English/variant fields can replace existing values, while omitted fields preserve them. Newer edits to those supplied fields after preview invalidate confirmation. Georgian admin overrides, gallery assignment, prices and ERP mappings remain independent. Existing legacy import RPCs stay compatible. Article/internal/secondary ERP component identifiers are not added as website product grouping keys.
Run npx supabase migration up --local, npm run test:master-storage, npm run test:component-db and npm run typecheck. Cancel any old staged Product Master previews and upload again after migration 0050. Download a fresh template from /admin/product-master. The spreadsheet template is generated by the existing template service, not a static workbook.

## Storage media library (0051)
Open /admin/products/media-library from Products or the bulk upload page. The admin-only listing reads product-images object metadata and both legacy/native image relationship tables; status counts are global, search and pagination are server-side (48 objects per page). Assigned = linked via either gallery relationship; ready = canonical WebP path with an exact existing website SKU but no relationship; unmatched = valid path with no product; invalid = unlinked noncanonical name or MIME. Search is case-insensitive for discovery only; assignment always uses the exact SKU. Select ready images on the current page, review their paths and confirm; a transaction rechecks object ID/version and product ID and refuses stale or duplicate selections. Existing galleries and product visibility are preserved. No object deletion, renaming, reassignment, image content decoding or native reordering is provided here. Existing Storage metadata is not a fresh byte-integrity verification; invalid objects are reported, not repaired. Attachment API is local-only; listing and assignment RPCs are service-role-only behind catalogue.edit. Run migration 0051, npm run test:product-media-library, npm run test:component-db, npm run test:admin-ui and npm run typecheck. SQL tests use synthetic metadata and rollback; verify actual browser thumbnails and attachment separately. Public bucket assets are accessible independently of product publication.

## Native Storage gallery management (0052)
Open any product editor's Photos tab. The Storage gallery editor shows currently referenced migrated copies and native image associations. Changes are staged until Save: move left/right, select a primary image, hide a migrated image reversibly, or detach a native image. Explicitly ordered Storage images appear ahead of external images in the effective gallery, including old manual external URLs. Unlisted images retain their prior relative order. Before any saved preference, the old manual-first behavior remains, followed by the original primary image and source order, then native images. The old URL-based editor is still accessible under the legacy-source section; it does not override a saved Storage ordering. A migrated hidden path keeps its original source URL and migration link; it stays assigned in the library and can be restored in the Photos tab. Native detachment removes only the relationship; the object remains ready in the library and can be reattached manually or through a later Excel import. The transaction compares the reviewed product/source/object snapshot with current data, preserves product visibility, audits changes, and refuses missing objects in the saved visible selection. It does not delete or rename files, and does not permanently prevent future matching. The API mutation is local-only and uses catalogue.edit. The SQL acceptance test uses synthetic Storage metadata, rolls back all records, and does not validate actual image bytes. Run migration 0052, npm run test:product-gallery, npm run test:component-db, npm run test:master-storage, npm run test:product-media-library, npm run test:admin-ui and npm run typecheck. Then verify the actual browser gallery/cover, restore and detach operations using local test products. Permanent cleanup of unused public Storage objects and removal of the old Vercel editor remain separate tasks.

## Phase 3.1 — Approved ERP product compositions (0053)
A website SKU is a commercial identity; ERP product_id is the technical physical component identity. Search exact barcodes, internal_code, secondary_barcode, master_product_id or ERP ID, explicitly choose components and positive integer quantities, save a draft, then confirm a separate approved composition. Approval requires every component to have source_present=true (most recent full component feed, not a product-only import), a nonblank barcode, and an exact match to the reviewed saved draft and latest approval version. The UI displays the latest approved snapshot and warns when the saved draft differs. A new approval inserts a new immutable version with reviewed IDs, metadata, quantities and actor; unchanged compositions do not create redundant versions. Prior versions are retained; service_role cannot directly insert/update/delete version rows. Products with approval history cannot be hard-deleted because the FK preserves that history. Barcode ambiguity across ERP records is not automatically resolved: ERP ID is the component identity and actual group membership/quantities require administrator verification. Approval currently uses catalogue.edit and is local-only. It is a planning approval, NOT a stock or checkout activation. Existing draft stock preview and experimental allocator still read draft mappings; do not use them for live checkout. No source writes, no auto grouping, no pricing/visibility changes, no order changes. No new company ERP connection established. Full feed presence is not a freshness guarantee or evidence of stock. History browsing, retiring a composition, batch candidate review, approved-version inventory/order cutover and reconciliation are subsequent phases. Run migration 0053 locally, npm run test:composition-review, npm run test:component-mapping, npm run test:component-db, npm run test:admin-ui and npm run typecheck. The rollback test uses synthetic ERP rows; do not mark real item-only imports verified by hand.


## Historical company mirror configuration

The earlier GTEX mirror exporters are retained for historical diagnostics, not the current ENZA workflow. Their old root template has been retired. Do not recreate `.env.erp.local` unless intentionally restoring that workflow from a private backup. The previous template (no credentials) is recorded here:

```dotenv
# Existing SUPABASE ERP MIRROR only (not original APEX DB).
# SELECT-only PostgreSQL role. Use dashboard connection details.
ERP_DB_HOST=
ERP_DB_PORT=5432
ERP_DB_NAME=postgres
ERP_DB_USER=
ERP_DB_PASSWORD=
# Optional alternate trusted CA. Default: bundled public Supabase CA.
# ERP_CA_FILE=

# REST alternative for product export (no PostgreSQL password required).
ERP_SUPABASE_URL=
# Prefer a restricted, SELECT-only key/role permitted to read the mirror.
ERP_SUPABASE_READ_KEY=
# Legacy anon key (only if the mirror's read policy permits access).
ERP_SUPABASE_ANON_KEY=
# Privileged fallback only when explicitly authorized. Prefer the read key.
ERP_SUPABASE_SERVICE_ROLE_KEY=
```
