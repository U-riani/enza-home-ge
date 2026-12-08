-- =====================================================================
-- 0027 — WHAT A PERSON CHANGED BY HAND, AND WHERE IT IS SAFE
-- Enza Home Georgia · owner's admin list, item 2
--
-- The owner wants to correct a product's size, colour and category by
-- hand — and wants those corrections to survive the imports.
--
-- THE CORRECTION THAT SHAPES THIS MIGRATION. The nightly ERP sync does
-- NOT touch content: it reads `enza_products(product_id, barcode)` and
-- `live_quantities`, and it writes warehouses, the APEX link and
-- quantities. Nothing else. The process that overwrites content is the
-- EXCEL Product Master import (`apply_product_master`), which replaces
-- name, subtitle, description, brand, material, colour, SEO, category and
-- subcategories whenever the spreadsheet cell is not empty.
--
-- So a hand edit is not protected by asking an importer to be careful. It
-- is protected by living somewhere no importer writes:
--
--   · `products.admin_overrides` — a JSON object, written only by the
--     admin screen. Every importer updates the BASE columns and never
--     looks at this one, so "the sync cannot wipe it" is a property of
--     the schema rather than a rule somebody has to remember;
--   · `product_extra_categories` — additional categories, admin only.
--     `category_id` stays the product's ONE home, because the breadcrumb,
--     the URL and the SEO description each need a single answer.
--
-- WHY CATEGORIES ARE A TABLE AND NOT MORE JSON. "Which products are in
-- category X" has to be a SQL filter. Scanning a jsonb column across
-- 3,204 products on every listing request is the shape of query that
-- took this site down once already (see the 2026-10-08 outage note).
-- Scalar fields are perfect for JSON; membership is not.
--
-- EACH OVERRIDE REMEMBERS WHAT IT REPLACED. `base` is the value that was
-- there when the person decided to change it, so the admin screen can say
-- "the ERP changed this, your version still applies" instead of hiding
-- the difference. Without it, drift is undetectable after the fact.
--
-- Nothing here changes what the site renders today: every override map is
-- empty and the junction table has no rows, so every product resolves to
-- exactly the value it resolves to now.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. the hand-edited fields
-- ---------------------------------------------------------------------
alter table public.products
  add column if not exists admin_overrides jsonb not null default '{}'::jsonb;

alter table public.products
  drop constraint if exists products_admin_overrides_is_object;
alter table public.products
  add constraint products_admin_overrides_is_object
  check (jsonb_typeof(admin_overrides) = 'object');

comment on column public.products.admin_overrides is
  'Fields a person changed by hand: {field: {value, base, at, by}}. Written ONLY by the admin screen — no importer reads or writes it, which is what makes a hand edit survive the next import. `base` is what the field held when the override was made, so drift can be reported.';

-- ---------------------------------------------------------------------
-- 2. size — the one field the owner asked for that has no home yet
--
-- The ERP carries `enza_products.size`; our catalogue has never read it.
-- The column is added now so the override layer covers it from the first
-- day, and the content import can fill it later without a second
-- migration. Null until something writes it: an empty column renders
-- nothing, exactly as today.
-- ---------------------------------------------------------------------
alter table public.products
  add column if not exists size text;

comment on column public.products.size is
  'Size as published (e.g. 070x120). Filled from the ERP later; overridable by hand. Text, never parsed into numbers — a size is an identifier, not a measurement this site computes with.';

-- ---------------------------------------------------------------------
-- 3. additional categories
--
-- `restrict` on the category, like `products.category_id`: a category
-- with products in it must not disappear from under them. `cascade` on
-- the product, because a deleted product has no memberships.
-- ---------------------------------------------------------------------
create table if not exists public.product_extra_categories (
  product_id  uuid not null references public.products(id) on delete cascade,
  category_id uuid not null references public.product_categories(id) on delete restrict,
  created_at  timestamptz not null default now(),
  created_by  text,

  primary key (product_id, category_id)
);

comment on table public.product_extra_categories is
  'Categories a product belongs to BESIDES products.category_id, which stays its single home for breadcrumbs, URL and SEO. Admin only: no importer writes here.';

create index if not exists product_extra_categories_category_idx
  on public.product_extra_categories (category_id);

-- ---------------------------------------------------------------------
-- 4. RLS — the same rule as every other catalogue table: readable exactly
--    when the product itself is readable
-- ---------------------------------------------------------------------
alter table public.product_extra_categories enable row level security;

drop policy if exists product_extra_categories_public_read on public.product_extra_categories;
create policy product_extra_categories_public_read
  on public.product_extra_categories for select
  to anon, authenticated
  using (exists (
    select 1 from public.products p
    where p.id = product_extra_categories.product_id
      and p.is_visible and p.is_active
  ));

-- the storefront reads; only the service role writes
revoke all on public.product_extra_categories from anon, authenticated;
grant select on public.product_extra_categories to anon, authenticated;
