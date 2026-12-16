# Phase 3.2.5 — Hosted ENZA ERP source → local development

Run from the root of enza-home-ge on dev-refactor. This is a development-only command, not a production sync job. It does not access APEX, GTEX Supabase, component mappings, website prices, orders or customer tables.

## Install

Pull dev-refactor. Migrations 0054 and 0055 are the previously distributed files. If you have untracked copies, move them aside after comparing them; never overwrite a different applied migration. Do not apply these migrations to the hosted database where ERP DDL was already applied manually. Reconcile hosted migration history and schema differences (including stock FKs and service-role grants) separately before deployment.

Run `npx supabase migration up --local`. The local schema must contain all four source tables. Existing local rows in these four tables are intentionally replaced by the command when `--apply` is passed. It preserves hosted timestamps by inserting rows rather than updating them; the warehouse seed names are replaced by the hosted names. It refuses replacement if external foreign keys reference the four tables. It is intended for a disposable development environment only, using the standard local schema.

Reuse `.env.legacy.local` (template: `.env.legacy.local.example`) in the repository root (already ignored by the repo's .env* rule). Do not commit or share this file. Keep the existing legacy credential for catalogue export:

```dotenv
LEGACY_SUPABASE_URL=https://oewhykebzkeilkvlifhi.supabase.co
# Keep existing legacy catalogue credential settings unchanged.
ENZA_SOURCE_SUPABASE_KEY=YOUR_HOSTED_ENZA_SERVICE_ROLE_KEY
```

If `LEGACY_SUPABASE_SERVICE_ROLE_KEY` is already configured with the correct key, omit `ENZA_SOURCE_SUPABASE_KEY`; the ERP command reuses it. The ERP command never falls back to the legacy anon or read key. Do not configure conflicting service credentials. The former separate `.env.enza-source.local` file is no longer read. Use the same hosted project and service-role key as the successful ERP server connection. The key is powerful; only the command's HTTP transport is GET-only, not the key itself. A narrowly scoped credential is preferred for future deployment. The website .env.local stays local. If the local PostgreSQL password differs from the standard postgres, set LOCAL_DATABASE_URL in .env.local using local port 54322 and a URL-encoded password. No shell environment credentials are loaded by the command.

## Run

```powershell
node --test tests/sync-local-erp-source.test.mjs
node scripts/sync-local-erp-source.mjs
```

Review the dry run. It performs two complete reads of the hosted four tables and checks exact counts, key uniqueness and matching response digests. The reads are not an atomic snapshot; keep ERP schedulers disabled while testing. The local operation is performed within a transaction and rolled back by default. When you have reviewed the counts and are ready to replace only the four local raw source tables:

```powershell
node scripts/sync-local-erp-source.mjs --apply
```

The expected counts as of the successful December 16 sync are 3735 products, 12 warehouses, 3735 price rows, and 12713 stock rows. Counts are not hard-coded except the 12 configured warehouse IDs. Stock is validated as nonnegative whole units within signed 32-bit range. If source contents change, the tool fails closed or reports the new counts; review them. The local SQL also checks quantity integrity without JavaScript rounding. The sync does not imply stock freshness or reconcile disappearing ERP rows, and never activates checkout or updates the component feed. Fix the component import SQL in the next stage; do not rerun the old snapshot importer yet.

## Verification

Run the eight offline tests, including the shared legacy credential configuration test. Actual hosted-to-local integration remains to be tested on the development machine. No remote database modifications or scheduler activation are part of this change.
