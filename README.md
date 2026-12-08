# ENZA HOME GEORGIA

A Georgian-market recreation of the Enza Home storefront
(<https://www.enzahome.com.tr/>) with a product catalogue, an availability
engine driven by the client's Excel workflow, and an order-request flow.

```bash
npm install
npm run dev      # http://localhost:3200
npm run build
```

## Architecture

```
PUBLIC SITE                          DATA
─────────────                        ────
/                 homepage           products.ts   catalogue    (slow-changing)
/products         master catalogue   inventory.ts  quantities   (weekly Excel)
  /[category]                        master.ts     orderability (monthly Master)
  /[category]/[sub]                        │
/p/[id]           product detail           ▼
/about  /contact                   lib/availability.ts
/return-policy                     ── in-stock · MTS · MTO · unavailable ──
/delivery-policy                           │
                                           ▼
ADMIN (no auth yet)                 product card · buy box · filters
/admin            data overview
/admin/import     Excel import
```

**The three data sources are deliberately separate.** A product never carries a
quantity; an inventory import never changes orderability; a master import never
changes quantities. `src/lib/import/apply.ts` enforces that, and the invariants
are covered by the checks described under *Testing* below.

## Availability rules

| Condition | Shown | CTA |
|---|---|---|
| `quantity > 0` | `მარაგშია — N ერთეული` | შეკვეთა |
| `quantity = 0`, orderable, **MTS** | `ადგილზე არ არის, შეკვეთა შესაძლებელია` + `ჩამოსვლის სავარაუდო ვადა: 1–2 თვე` | შეკვეთა |
| `quantity = 0`, orderable, **MTO** | same + `2–3 თვე` | შეკვეთა |
| `quantity = 0`, not orderable | `ამჟამად მიუწვდომელია` | disabled |

Lead times come from `LEAD_TIME` in `src/data/master.ts`, keyed by
`productionType` — never written per product.

## Excel import

`/admin/import` accepts `.xlsx`, `.xls` and `.csv`. Column headers are matched
against aliases in Georgian, English and Turkish, so the client's existing files
work unchanged.

- **Inventory (weekly)** — requires `SKU` and `Quantity`.
- **Master (monthly)** — requires `SKU` and `Production Type` (MTS/MTO);
  `Product Code` and `Orderable` optional.

Matching is by **SKU**, never by name. Every row is reported as
`updated / created / unmatched / duplicate / invalid`, and a file missing a
required column is rejected whole — nothing is applied. SheetJS is pulled from a
CDN only when an `.xlsx` is actually opened, so the public bundle stays clean.

## Catalogue

600 products across 10 categories and 55 subcategories, carrying **real
published data**: 561 have measured dimensions, 563 have technical
specifications and 133 have a product video. Nothing is fabricated — a product
missing a field renders without that section rather than with invented values.

## Testing

Verified in the browser against the running app:

- four availability states render the right copy and CTA
- category → subcategory navigation, mega menu, sidebar, filters, sorting
- Excel import: duplicate, unmatched, invalid-quantity, bad-production-type and
  missing-column cases all reported correctly
- inventory/master separation invariants (6 assertions, `applyInventoryImport` /
  `applyMasterImport`)
- 18 pages × 7 breakpoints (375→1440): no horizontal overflow
- 170 internal links resolve; no console errors; no broken images

See `PARITY.md` for the measured comparison against the reference.

## Admin access

`/admin` and `/api/admin` are gated by `src/middleware.ts` (HTTP Basic).
Credentials come from `ADMIN_USER` / `ADMIN_PASSWORD`; if either is missing the
section refuses every request rather than opening. Copy `.env.example` to
`.env.local` for local work.

## Known gaps
- Imports are parsed and validated for real but not persisted; wiring
  `applyInventoryImport` / `applyMasterImport` to a database is the only step left.
- Order requests are stored in `localStorage`, not sent anywhere.
  `submitOrderRequest` in `src/lib/orders.tsx` is the single seam to replace.
- Inventory and master data are demo values, flagged as such in the UI.
- Photography and the wordmark belong to Enza Home — see `ASSETS.md`.
