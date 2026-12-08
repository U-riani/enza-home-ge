-- =====================================================================
-- 0001 — CATALOGUE FOUNDATION
-- Enza Home Georgia · Phase 1, step 1
--
-- Creates ONLY the five catalogue tables agreed in SPEC-AUDIT.md §K:
--   product_categories, products, product_images, product_attributes, audit_log
--
-- This migration inserts NO data and no application code reads from it yet.
-- Pricing, inventory, reservations, orders, customers and APEX fields are
-- deliberately out of scope — they arrive in 0002+ so that each phase stays
-- reversible.
--
-- THE LOAD-BEARING RULE OF THIS MIGRATION
-- ---------------------------------------
-- `products.slug` must be able to hold all 600 existing product identifiers
-- byte-for-byte, because the live URL is /p/<slug> and no existing link may
-- break. Verified against src/data/products.ts before writing this file:
--   600 ids, 600 unique, all match ^[a-z0-9-]+$, longest is 36 chars,
--   and every one ends in its own SKU.
--
-- A SECOND FACT THAT SHAPED THE SCHEMA
-- ------------------------------------
-- Category slugs are NOT globally unique: `mirrors` and `bookcases` each
-- appear under two different parents in src/data/catalog.ts. Uniqueness is
-- therefore scoped to (parent_id, slug), using NULLS NOT DISTINCT so two
-- top-level categories cannot share a slug either.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- shared: updated_at maintenance
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- =====================================================================
-- 1. product_categories — self-referencing tree
--    depth 1 = the 10 top-level categories   → /products/<slug>
--    depth 2 = the 56 subcategories          → /products/<parent>/<slug>
-- =====================================================================
create table public.product_categories (
  id          uuid primary key default gen_random_uuid(),
  parent_id   uuid references public.product_categories(id) on delete restrict,
  slug        text        not null,
  label_ka    text        not null,
  sort_order  integer     not null default 0,
  is_active   boolean     not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),

  constraint product_categories_slug_format
    check (slug ~ '^[a-z0-9-]+$'),
  constraint product_categories_label_not_blank
    check (length(btrim(label_ka)) > 0),
  constraint product_categories_no_self_parent
    check (parent_id is null or parent_id <> id),

  -- scoped uniqueness: `mirrors` may exist under two parents, but never twice
  -- under the same one. NULLS NOT DISTINCT also blocks duplicate top-level slugs.
  constraint product_categories_parent_slug_key
    unique nulls not distinct (parent_id, slug)
);

comment on table  public.product_categories is
  'Category tree. Depth 1 = top-level (/products/<slug>), depth 2 = subcategory (/products/<parent>/<slug>).';
comment on column public.product_categories.slug is
  'URL segment. Unique within a parent only — `mirrors` and `bookcases` legitimately repeat across parents.';

create index product_categories_parent_idx on public.product_categories (parent_id);
create index product_categories_active_idx  on public.product_categories (is_active) where is_active;

create trigger product_categories_set_updated_at
  before update on public.product_categories
  for each row execute function public.set_updated_at();

-- =====================================================================
-- 2. products
-- =====================================================================
create table public.products (
  id                  uuid primary key default gen_random_uuid(),

  -- ---- identity -----------------------------------------------------
  -- slug IS the public URL segment. It carries the current product id
  -- verbatim (e.g. 'visco-therapy-standart-103523'). Never regenerate it
  -- from the name: doing so would break a live link.
  slug                text        not null,
  sku                 text        not null,
  barcode             text,
  -- The only key that may ever join to APEX (spec §10). Null until the
  -- client supplies the mapping; never the product name.
  apex_product_code   text,

  -- ---- content ------------------------------------------------------
  name_ka             text        not null,
  subtitle_ka         text,
  description_ka      text,
  brand               text,
  collection          text,
  material            text,
  colour_ka           text,

  -- ---- placement ----------------------------------------------------
  -- The top-level category. Subcategories are held as slugs resolved
  -- within this category, mirroring how the site filters today. A proper
  -- junction table is a deliberate follow-up (see supabase/README.md).
  category_id         uuid references public.product_categories(id) on delete restrict,
  subcategory_slugs   text[]      not null default '{}',

  -- ---- merchandising ------------------------------------------------
  is_visible          boolean     not null default true,   -- spec §7 / §34
  is_active           boolean     not null default true,
  is_new              boolean     not null default false,
  is_featured         boolean     not null default false,
  badge_ka            text,

  -- ---- SEO ----------------------------------------------------------
  seo_title           text,
  seo_description     text,

  -- ---- provenance ---------------------------------------------------
  source_name         text,          -- original EN/TR name, kept for auditability
  discontinued        boolean     not null default false,

  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),

  constraint products_slug_format
    check (slug ~ '^[a-z0-9-]+$' and length(slug) between 1 and 128),
  constraint products_sku_not_blank
    check (length(btrim(sku)) > 0),
  constraint products_name_not_blank
    check (length(btrim(name_ka)) > 0),
  -- Every element must look like a slug. A CHECK cannot contain a subquery,
  -- so the array is flattened and matched as one string; an empty array
  -- collapses to '' and is accepted by the optional group.
  constraint products_subcategory_slugs_format
    check (array_to_string(subcategory_slugs, ',') ~ '^([a-z0-9-]+(,[a-z0-9-]+)*)?$')
);

comment on table  public.products is
  'Website Product Master. Visibility is independent of stock (spec §7, §34).';
comment on column public.products.slug is
  'Public URL segment: /p/<slug>. Holds the pre-migration product id verbatim. NEVER regenerate.';
comment on column public.products.apex_product_code is
  'The ONLY permitted APEX join key (spec §10). Null until the client supplies the mapping.';
comment on column public.products.subcategory_slugs is
  'Subcategory slugs resolved within category_id. Slugs repeat across parents, so they are only meaningful together with the category.';

-- slug and sku are the two hard identities
create unique index products_slug_key on public.products (slug);
create unique index products_sku_key  on public.products (sku);

-- nullable identifiers: unique only among the rows that actually have one
create unique index products_apex_product_code_key
  on public.products (apex_product_code) where apex_product_code is not null;
create unique index products_barcode_key
  on public.products (barcode)           where barcode is not null;

create index products_category_idx   on public.products (category_id);
create index products_visible_idx    on public.products (is_visible, is_active);
create index products_subcats_gin    on public.products using gin (subcategory_slugs);

create trigger products_set_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

-- =====================================================================
-- 3. product_images
--    Images are SKU-verified upstream. The migration enforces the two
--    invariants that protect that work: at most one primary image per
--    product, and no duplicate url within a product.
-- =====================================================================
create table public.product_images (
  id          uuid primary key default gen_random_uuid(),
  product_id  uuid        not null references public.products(id) on delete cascade,
  url         text        not null,
  alt_ka      text,
  sort_order  integer     not null default 0,
  is_primary  boolean     not null default false,
  source      text,        -- e.g. ENZA_IMAGE_EXPORT | YB_PRODUCT_IMAGES | TURKISH_PRODUCT_PAGE
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),

  constraint product_images_url_is_https
    check (url ~ '^https://'),
  constraint product_images_unique_url_per_product
    unique (product_id, url)
);

comment on table public.product_images is
  'Verified product imagery. A URL may legitimately be shared by sibling variants, so uniqueness is per product, not global.';

create unique index product_images_one_primary_per_product
  on public.product_images (product_id) where is_primary;

create index product_images_product_order_idx
  on public.product_images (product_id, sort_order);

create trigger product_images_set_updated_at
  before update on public.product_images
  for each row execute function public.set_updated_at();

-- =====================================================================
-- 4. product_attributes
--    Holds both dimensions and specifications as typed key/value rows,
--    matching the current Dimensions{} + specs[][] shape without losing
--    the distinction between them.
-- =====================================================================
create type public.product_attribute_group as enum ('dimension', 'spec', 'feature', 'care');

create table public.product_attributes (
  id          uuid        primary key default gen_random_uuid(),
  product_id  uuid        not null references public.products(id) on delete cascade,
  group_name  public.product_attribute_group not null,
  key_ka      text        not null,
  value_ka    text        not null,
  unit        text,
  sort_order  integer     not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),

  constraint product_attributes_key_not_blank
    check (length(btrim(key_ka)) > 0),
  constraint product_attributes_value_not_blank
    check (length(btrim(value_ka)) > 0),
  constraint product_attributes_unique_key_per_group
    unique (product_id, group_name, key_ka)
);

comment on table public.product_attributes is
  'Dimensions, specifications, features and care text. Values are stored exactly as published — never converted or inferred.';

create index product_attributes_product_idx
  on public.product_attributes (product_id, group_name, sort_order);

create trigger product_attributes_set_updated_at
  before update on public.product_attributes
  for each row execute function public.set_updated_at();

-- =====================================================================
-- 5. audit_log — generic, per spec §39
--    Written for products, categories, images, attributes now; orders,
--    stock adjustments, refunds and settings reuse it later.
-- =====================================================================
create table public.audit_log (
  id           bigint generated always as identity primary key,
  entity_type  text        not null,
  entity_id    text        not null,
  action       text        not null,   -- INSERT | UPDATE | DELETE | PUBLISH | ROLLBACK
  field        text,
  old_value    text,
  new_value    text,
  changed_by   text        not null default 'system',
  reason       text,
  changed_at   timestamptz not null default now(),

  constraint audit_log_entity_type_not_blank check (length(btrim(entity_type)) > 0),
  constraint audit_log_action_not_blank      check (length(btrim(action)) > 0)
);

comment on table public.audit_log is
  'Append-only change log (spec §39). No updates or deletes are permitted by policy.';

create index audit_log_entity_idx     on public.audit_log (entity_type, entity_id, changed_at desc);
create index audit_log_changed_at_idx on public.audit_log (changed_at desc);

-- =====================================================================
-- ROW LEVEL SECURITY
--   Enabled on every table from the start. Writes are reserved for the
--   service role (which bypasses RLS); the anon/authenticated roles get
--   read access only, and only to catalogue rows that are meant to be
--   public. audit_log is not readable by the public at all.
-- =====================================================================
alter table public.product_categories enable row level security;
alter table public.products           enable row level security;
alter table public.product_images     enable row level security;
alter table public.product_attributes enable row level security;
alter table public.audit_log          enable row level security;

create policy product_categories_public_read
  on public.product_categories for select
  to anon, authenticated
  using (is_active);

-- A hidden product is invisible to the public even though it stays in the
-- master (spec §34). Stock is NOT part of this condition — visibility and
-- availability are independent axes.
create policy products_public_read
  on public.products for select
  to anon, authenticated
  using (is_visible and is_active);

create policy product_images_public_read
  on public.product_images for select
  to anon, authenticated
  using (exists (
    select 1 from public.products p
    where p.id = product_images.product_id
      and p.is_visible and p.is_active
  ));

create policy product_attributes_public_read
  on public.product_attributes for select
  to anon, authenticated
  using (exists (
    select 1 from public.products p
    where p.id = product_attributes.product_id
      and p.is_visible and p.is_active
  ));

-- no public policy on audit_log: default deny for anon/authenticated
