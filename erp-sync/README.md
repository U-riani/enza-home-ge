# ERP → website sync

Read-only exporter from the owner's ERP mirror (its own Supabase project) into
the two feeds the website already understands. It lives outside the Next app on
purpose: the storefront must never carry a Postgres driver, and this runs on an
operator's machine or a server, never in a browser.

## Once

```bash
cd erp-sync && npm install
```

Credentials come from the owner's own test-connection folder and are never
copied into this repository:

```
ERP_DIR=/path/to/test_connection   # must contain .env and supabase-ca.crt
```

The default is `/Users/zukameskhishvili/Desktop/test_connection`.

## Every time

```bash
cd erp-sync && node export.js
```

Writes to `erp-sync/out/`:

| file | what it is | where it goes |
|---|---|---|
| `warehouses.csv` | the 12 ERP warehouses, with the agreed `is_sellable_online` flag | `apply_erp_links.py` |
| `product-links.csv` | our `sku` → their `product_id` (§10) | `apply_erp_links.py` |
| `stock-feed.csv` | §17's own four columns: ProductCode, WarehouseCode, Quantity, UpdatedAt | `/admin/stock`, by upload |

Then:

```bash
SUPABASE_ACCESS_TOKEN=... python3 ../supabase/checks/apply_erp_links.py          # dry run
SUPABASE_ACCESS_TOKEN=... python3 ../supabase/checks/apply_erp_links.py --apply
```

…and upload `out/stock-feed.csv` in **/admin/stock**: check the simulation, then
apply. Stock deliberately goes through that screen rather than this script —
that path already writes `apex_quantity` and `last_apex_sync_at` only (§18),
leaves reservations and manual corrections alone (§16, §19), and records the run
in the integration journal (§45).

## The bridge, and why it is `barcode`

Our SKU equals their `enza_products.barcode`. Measured on the live data:
unique on their side (3,685 distinct over 3,685 rows, no duplicates) and it
links **2,372 of our 4,355 products**. `internal_code` was tested as a
fallback and added **nothing** — every product it could link was already linked
— so it is not used.

## What this does not do

- **It never writes to the ERP.** That database is the other system's record.
- **It does not touch prices.** `products_prices` holds 3,685 initial and 2,578
  sales prices, but the website shows only the owner's published official
  Georgian price list; an ERP figure must not become a displayed price.
- **It does not decide availability.** The feed carries all 12 warehouses;
  `v_product_availability` counts only the sellable ones, and reservations are
  the website's own (§13, §16).
