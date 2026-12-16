# Phase 3.2.6 — Local ERP source to components

Development only. First commit the raw source copy from Phase 3.2.5 (node scripts/sync-local-erp-source.mjs --apply). Apply migration 0056 locally. Do not apply to the hosted live website at this stage.

Run the offline tests and rollback-only local database tests:

```powershell
node --test tests/sync-local-components.test.mjs
npm run test:component-db
```

Use the verified time of the ERP source read, not the time of local import. The December 16 repeated verification began at 12:26:50 Georgia time; use this conservative timestamp only for that same verified data (scheduler disabled, initial empty destination and matching dry run).

```powershell
node scripts/sync-local-components.mjs --captured-at=2026-12-16T12:26:50+04:00
# After successful dry run:
node scripts/sync-local-components.mjs --captured-at=2026-12-16T12:26:50+04:00 --apply
```

Expected: 3735 source-present items, 12 source warehouses, 6 provisionally sellable warehouses, 12713 stock rows. Raw data remains unchanged. The bridge validates raw source integrity, rejects rows newer than the claimed capture, and delegates to the full component feed importer. Stale or repeated capture times are rejected; do not invent a new timestamp to bypass this. Existing component stock absent from the full feed is removed; missing items remain with source_present=false, missing warehouses become non-sellable. Approved compositions, drafts, historical allocations, website prices, orders and legacy inventory are not edited.

The existing six-ID allowlist is retained for local preview; business eligibility must be confirmed before production. The source capture is operator-attested, not an automated completion marker. The original Python script still does not reconcile vanished ERP records or publish atomic batches, so never treat a later raw copy alone as proof of complete/fresh ERP stock. Production scheduling and checkout remain disabled. SQL regression tests and real local integration must be run by the developer.
