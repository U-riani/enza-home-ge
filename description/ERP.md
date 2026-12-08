# APEX ERP integration

The Next.js application reads an ERP mirror through PostgreSQL (`src/lib/erp/read.ts`), using TLS certificate validation and a separate connection configured by `ERP_DB_*` variables. The reviewed queries are read-only; the ERP account should also have read-only grants. Physical inventory is imported into the website database, not written back to the ERP.

## Stock synchronization

`src/app/api/cron/stock-sync/route.ts` reads warehouses, product identifiers and quantities, plans mappings and applies the stock feed. `vercel.json` schedules it for 05:00 Tbilisi daily, with a health check at 08:00. A separate ERP content endpoint exists but is not scheduled in the reviewed Vercel configuration.

The historical integration matched website SKU to ERP barcode. The website stores the ERP product identifier after matching; do not join by name. Website reservations and manual corrections are separate from ERP quantities, and sellable warehouses determine online availability. ERP prices do not automatically become official website prices. See [data authority](AUTHORITY.md).

## Standalone export utility

`erp-sync/export.js` is a separate Node.js tool. It reads credentials and a CA certificate from the folder specified by `ERP_DIR`. Set this explicitly rather than relying on the previous developer's machine-specific default.

```bash
cd erp-sync
npm ci
# Set ERP_DIR to the authorized development connection folder.
node export.js
```

By default the exporter reads `datasets/COMBINED-MASTER.csv` relative to the repository root; `MASTER_CSV` can still override this path.

The tool writes warehouse, product-link and stock-feed CSVs to its output directory. Review outputs and verify the target before importing. Do not commit generated exports or credentials. The historical workflow used `supabase/checks/apply_erp_links.py` for mappings and `/admin/stock` for feed upload; review the scripts and current admin workflow first.

Verify current linkage coverage, synchronization freshness, warehouse rules and reservations in the target environment. Historical counts are not current database measurements.
