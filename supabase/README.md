# Supabase — Phase 1

Database foundation for the Enza Home Georgia migration. See `SPEC-AUDIT.md` for how this
fits the wider plan.

**State today: migration `0001` is written but has NOT been run.** No Supabase project exists
yet, no application code reads from the database, and nothing in `src/` was changed.

---

## What `0001` creates

Exactly the five tables agreed in the audit, and nothing else:

| Table | Purpose |
|---|---|
| `product_categories` | self-referencing tree — 10 top-level + 56 subcategories |
| `products` | website Product Master |
| `product_images` | verified imagery, ordered, one primary per product |
| `product_attributes` | dimensions / specs / features / care as typed key-value rows |
| `audit_log` | generic append-only change log (spec §39) |

Plus: `pgcrypto`, a shared `set_updated_at()` trigger function, one enum
(`product_attribute_group`), and RLS enabled on all five tables.

---

## The URL contract — the most important thing in this migration

The live site serves products at `/p/<slug>`, and **no existing link may break**.

`products.slug` therefore carries the current product `id` **verbatim**. It is not derived
from the product name and must never be regenerated.

Verified against `src/data/products.ts` before the schema was written:

- 600 ids, **600 unique**
- every one matches `^[a-z0-9-]+$`
- longest is 36 characters
- every one ends in its own SKU

`products_slug_key` enforces uniqueness; `products_slug_format` enforces the shape. If a future
import ever tries to change a slug, the correct response is a 301 map agreed in advance — not
an UPDATE.

---

## Two data facts that shaped the schema

**1. Category slugs are not globally unique.** `mirrors` appears under both `bedroom` and
`dining`; `bookcases` under both `extra` and `youth`. A naive `UNIQUE(slug)` would have failed
on the very first load. Uniqueness is scoped:

```sql
unique nulls not distinct (parent_id, slug)
```

`NULLS NOT DISTINCT` matters: without it, two top-level categories could share a slug, because
Postgres normally treats NULL parents as distinct from each other.

**2. A product's subcategories are only meaningful inside its own category.** Because the same
slug repeats across parents, `subcategory_slugs` is resolved within `category_id` — exactly how
`src/lib/catalog.ts` filters today.

---

## Deliberate deferrals

| Not in `0001` | Why | Arrives in |
|---|---|---|
| prices | pricing has its own authority rules and version/rollback semantics; mixing it in would blur them | `0003` (Phase 3) |
| inventory, warehouses, reservations | needs the warehouse list and `is_sellable_online` from the client | `0004` (Phase 4) |
| `apex_*` sync fields | nothing about APEX is known yet (`SPEC-AUDIT.md` §G) | Phase 5 |
| customers, orders, payments | later phases | Phase 6+ |
| a `product_subcategories` junction table | would be the sixth table; the array matches current behaviour exactly and keeps this step small | optional `0002` |

`products.apex_product_code` **is** present and nullable, so the mapping can be filled in later
without another schema change. It is the only key permitted to join to APEX (spec §10) — never
the product name.

---

## Preflight

Run this before `0001`. It validates the live catalogue against every constraint the migration
declares, so a violation surfaces here rather than halfway through a load.

```bash
python3 supabase/checks/0001_preflight.py
```

Current result:

```text
note   categories parsed: 10 top-level, 56 subcategories
note   slugs repeating across parents (legal, scoped unique):
       {'mirrors': ['bedroom', 'dining'], 'bookcases': ['extra', 'youth']}
note   products parsed: 600 ids, 600 skus, 600 categories
note   image URLs referenced: 3288 (3250 distinct)
PASS   the current catalogue satisfies every constraint in 0001.
```

---

## Applying the migration

Not yet done — these are the steps for when the Supabase project exists.

```bash
# 1. create the project in the Supabase dashboard, then:
npx supabase login
npx supabase link --project-ref <PROJECT_REF>

# 2. review what would run
npx supabase db diff --linked

# 3. apply
npx supabase db push
```

**The SQL in `0001` has not been executed against any PostgreSQL instance.** There is no local
Postgres or Docker on this machine, so it could not be syntax-checked by running it. It was
written against PostgreSQL 15+ semantics (`UNIQUE NULLS NOT DISTINCT`, `generated always as
identity`, partial unique indexes), which Supabase satisfies. Run step 2 before step 3 and
treat the first `db push` as the real syntax check.

---

## Security posture

RLS is on for all five tables from the start.

- `anon` / `authenticated`: **read only**, and only `is_active` categories and
  `is_visible AND is_active` products plus their images and attributes.
- `audit_log`: **no public policy at all** — default deny.
- All writes go through the service role, which bypasses RLS. That key stays server-side and
  must never reach the browser bundle.

Note that visibility is **independent of stock** (spec §7 / §34). A product with zero stock is
still readable; a hidden product is not, regardless of stock.

---

## What has to be decided before `0002`

1. **Vercel Blob** — confirmed being retired. Once `0003` lands, the 141 approved Georgian
   prices that could not be published (the Blob store is suspended) can finally go live.
2. **Junction table or array** for subcategories — the array ships now; say the word if you want
   referential integrity instead.
3. **Which catalogue loads first** — the current 600 products, or the 4,355-product
   `COMBINED-MASTER.csv`. The audit recommends seeding the full master into a *staging* schema
   and diffing before anything switches over.
