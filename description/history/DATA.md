> Historical record from the original implementation; not a current deployment or readiness statement.

# Data sources

> The owner manages all of this from **/admin** — upload, preview, confirm.
> Nothing below requires a developer or a deployment. See "Admin panel" at the end.

Three files feed the site. They are deliberately separate and one never writes
another's fields.

| Source | Owns | Cadence | State |
|---|---|---|---|
| `src/data/products.ts` | name, images, dimensions, specifications, video, price, category | on catalogue change | 600 products, real |
| `src/data/master.ts` | MTS / MTO and orderability | when the owner sends a new price list | 413 records, **real** |
| `src/data/inventory.ts` | physical stock quantity | weekly | 122 records, **real** |

`src/lib/availability.ts` is the only place that combines them.

## MTS / MTO — from the owner's price list

Source file: **YB&EH updated price list aug.xlsx**

- 3 sheets: `Price List Updated` (13,062 rows), `KK -Discountinued` (19,546),
  `Bags` (2). All are read.
- Two header rows: Turkish on row 1, English on row 2. Data starts on row 3.
  The parser finds the header itself, so a future export may move it.
- Column **K `Item ID`** joins to our `sku`, after stripping leading zeros: the
  workbook zero-pads to 8 digits (`01249754`), the catalogue does not
  (`1249754`).
- Column **A `Malzeme Kodu`** is a separate Yataş ERP code. It has **zero**
  overlap with our SKUs and is stored as `productCode` only, never as the key.
- Column **J `MTO/MTS`** carries the literal strings `MTS` or `MTO`.
- Column **I `Ürün Durumu`**: `KK` marks a discontinued line. Those 8 matched
  products are recorded `orderable: false` so they are not offered for sale.

Lead times are a property of the type, never of the row:

| Type | Georgian |
|---|---|
| MTS | ჩამოსვლის ვადა: 1–2 თვე |
| MTO | ჩამოსვლის ვადა: 2–3 თვე |

## Products with no row in the price list

187 of the 600 catalogue products have no `Item ID` in the workbook. They are
**not** recorded as unavailable, because that would be a guess. They resolve to
the `unknown` state and read „მარაგის დაზუსტება საჭიროა“. The full list is in
`datasets/UNMATCHED-SKUS.csv` for the owner to check.

## Prices — NOT imported

The workbook has only **Q `Fiyat EUR`** and **R `Fiyat USD`**. There is no GEL
column, no VAT flag and no retail/wholesale marker. These are supplier export
figures, not Georgian customer-facing prices, so site prices are untouched. If
the owner confirms a conversion rule, the mapping is one column away.

## Availability rule

```
real stock file imported AND quantity > 0  → მარაგშია — X ერთეული
quantity 0, orderable, MTS                 → ადგილზე არ არის — შეკვეთა შესაძლებელია / 1–2 თვე
quantity 0, orderable, MTO                 → ადგილზე არ არის — შეკვეთა შესაძლებელია / 2–3 თვე
quantity 0, not orderable                  → ამჟამად მიუწვდომელია
no master row                              → მარაგის დაზუსტება საჭიროა   (unknown)
```

Both sources are now real, so quantities take priority and the MTS/MTO lead
times fill in behind them. `quantity` means sellable stock, already net of the
reserved column.

## Re-importing when the price list changes

Admin → Import → „MTS/MTO სია (ფასების ფაილი)“ → upload the new .xlsx.
The screen validates, matches on `Item ID`, and reports updated / unmatched /
duplicate / invalid per row before anything is applied. No code change needed.

## Physical stock — from the Live Stock export

Source file: **Enza Home live stock 03.09.xlsx**

- One sheet, one header row, 2,988 data rows, Georgian headers.
- Column **A `შტრიხკოდი`** (barcode) joins to our `sku`. It is never empty and
  maps to exactly one name and one internal code.
- Column **B `შიდა კოდი`** does **not** join to `sku` at all. It matches the
  price list's `Malzeme Kodu`, giving a second route that was cross-checked
  against the barcode route: the two agreed on every product and every
  quantity, and barcode additionally reached NORTE and LORETO. Barcode is
  therefore the sole key; 333 rows have no internal code anyway.
- Column **I `live ნაშთი`** is the physical balance, all integers, no negatives,
  no blanks, minimum 1.
- Column **J `რეზერვი`** is units already sold or committed to another
  customer, so they cannot be offered as available.
- Column **H `საწყობი`**: six warehouses. A product occupies one row per
  warehouse and never appears twice in the same one.

### Aggregation rule (owner-confirmed)

Aggregate by barcode **first**, subtract **after**:

```
onHand   = SUM(live ნაშთი)  across every warehouse for that barcode
reserved = SUM(რეზერვი)     across every warehouse for that barcode
quantity = onHand − reserved          (floored at zero)
```

Never per row, and never from a single location. A worked example from the real
file, LEGATO (`1468796`):

| Warehouse | live ნაშთი | რეზერვი |
|---|---|---|
| Enza Home Agmashenebeli | 1 | 0 |
| Enza Home East Point | 1 | 0 |
| General Lilo | 1 | 1 |
| **Total** | **3** | **1** |

The site shows „მარაგშია — 2 ერთეული“, one number, never a per-warehouse split.
The breakdown is stored on each record for admin and debugging only.

95 of the 122 matched products span more than one location.
- Column **G `საბითუმო ფასი`** is a wholesale figure and is **not** imported.

Mapping result: 282 of 2,988 rows matched 122 catalogue products, 677 units on
hand, 21 reserved, 656 sellable. The other 2,706 rows are Yataş and Enza lines
outside our catalogue and are reported as unmatched, never silently dropped.
Zero invalid rows, zero ambiguous matches.

### The export is not a full snapshot

There is not a single zero-quantity row in 2,988, so the file lists only what
currently has stock. A catalogue product absent from it is treated as none on
hand and falls through to the Master file's MTS/MTO lead times. It is never
reported as a hard zero on this file's authority alone, and the 186 products
with neither a stock row nor a Master row show
„მარაგის ინფორმაცია მიუწვდომელია“ rather than a fabricated state.

### Stock outranks orderability (owner-confirmed)

Four products are discontinued in the price list but still have sellable units
on the shelf, and they stay on sale. A discontinued line only falls back to the
MTS/MTO and orderability rules once its sellable quantity reaches zero.

### Reserve reaching zero

Six products have their whole balance reserved. They are never shown as
„მარაგშია — 0 ერთეული“; they fall through to the MTS/MTO lead times exactly as
a product with no stock row would.

## Admin panel

`/admin`, protected by the existing HTTP Basic gate (fail-closed when the
credentials are unset). Three sections, one per dataset:

| Section | Uploads | Writes |
|---|---|---|
| ფასების მართვა | price list | price, oldPrice |
| მარაგების მართვა | Live Stock | quantity, onHand, reserved |
| MTS / MTO | price list | orderability, MTS/MTO |

### How an upload becomes live

1. The browser parses the workbook, finds the header row and the columns by
   alias, and matches on the identifier with leading zeros stripped.
2. It shows a preview: totals, matched, unmatched, invalid, duplicate, price
   changes, discount changes, unchanged, and products the file did not mention.
   Nothing has left the machine yet.
3. On **დადასტურება და გამოქვეყნება** the records are posted to
   `/api/admin/<dataset>/publish`, which re-validates every row against the
   catalogue rather than trusting the upload.
4. Publishing writes the version blob, appends to history, then overwrites
   `current.json`. That last write is the atomic swap.

If any step fails the active version is untouched: the site keeps serving the
previous data, never a half-applied import.

### Storage

A private Vercel Blob store, `enza-home-ge-data`:

```
data/<dataset>/current.json          the version the site reads
data/<dataset>/versions/<id>.json    every version ever published
data/<dataset>/history.json          the import log, newest first
```

### Import modes

- **ნაწილობრივი** merges the upload over the active version, so products absent
  from the file keep their current values. This is the default.
- **სრული** makes the upload the whole dataset. Only this mode can remove a
  promotion that no longer exists, and the preview warns before it does.

### Rollback

Every history row offers **ამ ვერსიაზე დაბრუნება**. A rollback republishes the
chosen version as a new one, so it is atomic in exactly the same way and the
trail stays intact.

### Pricing is wired but not switched on

Every price on the site now resolves through `priceFor(sku)` / `usePrice(sku)`:
cards, product page, rails, featured slider, search, cart, cart drawer, order
modal, outlet, campaigns, structured data, instalments and cart totals. While no
pricing version is published it falls back to the catalogue figure, so the
storefront looks exactly as it did. The moment the owner publishes one, it wins
everywhere at once.
