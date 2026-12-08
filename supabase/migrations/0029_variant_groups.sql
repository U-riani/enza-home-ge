-- =====================================================================
-- 0029 — WHICH PRODUCTS ARE THE SAME THING IN ANOTHER SIZE
-- Enza Home Georgia · owner's item 5
--
-- A size is a separate product here: „მატრასი 070x120" (1065684) and
-- „მატრასი 060x120" (1065687) are two rows with their own SKUs, prices
-- and stock. So a size selector has to move BETWEEN products, and that
-- needs a key saying which ones belong together.
--
-- NEITHER SOURCE COULD SUPPLY IT, measured before this column was added:
--
--   · the ERP's `master_product_id` is filled on all 1,280 linked
--     products and is UNIQUE on every one of them — 1,280 rows, 1,280
--     distinct values, zero groups. It is a product id, not a parent;
--   · grouping by the product name gives 70 families over 262 products,
--     but only 31 of them have one product per size. The rest hold
--     several colours at the SAME size („essentials ხელის პირსახოცი" is
--     six products, all 50x90), so a selector built on names would offer
--     „100x200" three times.
--
-- So the key is set BY A PERSON. The admin screen proposes the 31 clean
-- families for one click and otherwise stays out of the way: automation
-- suggests, a human decides, and a wrong link cannot send a customer to
-- the wrong product.
--
-- No override machinery is needed. Nothing except the admin screen ever
-- writes this column, so a hand-made group is safe from every importer
-- by construction — the same reason `product_extra_categories` needs no
-- protection either.
--
-- Null everywhere until someone groups something, and a product alone in
-- a group renders exactly as it does today.
-- =====================================================================

alter table public.products
  add column if not exists variant_group text;

comment on column public.products.variant_group is
  'Products sharing this key are the same item in different sizes (§ item 5). Set by hand in the admin screen; no importer writes it. Null means "no siblings", which is how every product starts.';

alter table public.products
  drop constraint if exists products_variant_group_shape;
alter table public.products
  add constraint products_variant_group_shape
  check (variant_group is null
         or (length(btrim(variant_group)) between 2 and 80
             and variant_group = btrim(variant_group)));

-- the storefront asks "who else is in this group?" on a product page, so
-- the lookup has to be an index rather than a scan of 4,355 rows
create index if not exists products_variant_group_idx
  on public.products (variant_group)
  where variant_group is not null;
