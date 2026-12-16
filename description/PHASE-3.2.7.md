# Phase 3.2.7 — ERP catalogue in product mapping

Apply migration 0057 to local Supabase only. The existing product ERP mapping tab now has a collapsible, paginated catalogue. Search names by literal substring; identifiers match exactly, preserving leading zeros. Default filter is source-present; missing and unverified records are visible through filters but cannot be added in this browser. Group actions show candidates, never automatically add them. Physical stock shows only recorded warehouse rows (including non-sellable locations), not reserved-adjusted availability. No ERP prices are used for selling prices. The existing draft save, approval, history and draft availability preview remain intact. All reads use the existing permission-gated local website database connection. No direct ERP server, hosted source credentials, new environment files, schedulers or checkout changes.

Run:
```powershell
npx supabase migration up --local
npm run typecheck
npx tsx --tsconfig tsconfig.json tests/erp-browser.test.ts
npm run test:component-db
npm run test:composition-review
npm run dev
```

Ensure the Phase 3.2.6 component import was committed. In Admin, open a commercial product, open ERP mapping, then open the catalogue. Check search by exact barcode and Artic, name search, pagination, missing/unverified filtering, physical stock detail, adding a verified component with quantity 1, manual quantity changes and saving/approval. The 6 eligible warehouses remain a provisional development rule. The data timestamp is the existing operator-attested capture, not a live refresh. The UI and tests still require execution on the development machine.
