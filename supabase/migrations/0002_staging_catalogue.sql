-- =====================================================================
-- 0002 — STAGING CATALOGUE
-- Enza Home Georgia · Phase 2, step 1
--
-- Creates a `staging` schema that mirrors the five catalogue tables from
-- 0001. The full 4,355-product master is loaded HERE first, so it can be
-- diffed against the live 600 before anything touches `public`.
--
-- Nothing in `public` is read or written by this migration.
-- Nothing is promoted automatically. Promotion is a separate, reviewed step.
--
-- Why a schema and not a temp table: the diff is not a one-off. Categories
-- still need a business mapping (see DIFF-0002.md), so staging will be
-- reloaded several times before anything is promoted.
-- =====================================================================

create schema if not exists staging;

comment on schema staging is
  'Pre-promotion catalogue. Mirrors public.* structurally. Never read by the application.';

-- ---------------------------------------------------------------------
-- staging.product_categories
-- ---------------------------------------------------------------------
create table staging.product_categories (
  id          uuid primary key default gen_random_uuid(),
  parent_id   uuid references staging.product_categories(id) on delete restrict,
  slug        text        not null,
  label_ka    text        not null,
  sort_order  integer     not null default 0,
  is_active   boolean     not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),

  constraint staging_product_categories_slug_format
    check (slug ~ '^[a-z0-9-]+$'),
  constraint staging_product_categories_parent_slug_key
    unique nulls not distinct (parent_id, slug)
);

-- ---------------------------------------------------------------------
-- staging.products
--
-- Same constraints as public.products, deliberately. If a row cannot be
-- inserted here it would not survive promotion either, so staging is a
-- real gate rather than a dumping ground.
--
-- Two extra columns exist only in staging, to carry the diff:
--   source_category / source_subcategory — the raw Enza labels, kept so the
--   category mapping can be built and audited without re-reading the CSV.
-- ---------------------------------------------------------------------
create table staging.products (
  id                  uuid primary key default gen_random_uuid(),
  slug                text        not null,
  sku                 text        not null,
  barcode             text,
  apex_product_code   text,

  name_ka             text        not null,
  subtitle_ka         text,
  description_ka      text,
  brand               text,
  collection          text,
  material            text,
  colour_ka           text,

  category_id         uuid references staging.product_categories(id) on delete restrict,
  subcategory_slugs   text[]      not null default '{}',

  is_visible          boolean     not null default true,
  is_active           boolean     not null default true,
  is_new              boolean     not null default false,
  is_featured         boolean     not null default false,
  badge_ka            text,

  seo_title           text,
  seo_description     text,

  source_name         text,
  discontinued        boolean     not null default false,

  -- staging-only provenance
  source_category     text,
  source_subcategory  text,
  origin              text        not null,   -- LIVE_600 | MASTER_NEW

  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),

  constraint staging_products_slug_format
    check (slug ~ '^[a-z0-9-]+$' and length(slug) between 1 and 128),
  constraint staging_products_sku_not_blank
    check (length(btrim(sku)) > 0),
  constraint staging_products_name_not_blank
    check (length(btrim(name_ka)) > 0),
  constraint staging_products_subcategory_slugs_format
    check (array_to_string(subcategory_slugs, ',') ~ '^([a-z0-9-]+(,[a-z0-9-]+)*)?$'),
  constraint staging_products_origin_known
    check (origin in ('LIVE_600', 'MASTER_NEW'))
);

create unique index staging_products_slug_key on staging.products (slug);
create unique index staging_products_sku_key  on staging.products (sku);
create unique index staging_products_apex_key
  on staging.products (apex_product_code) where apex_product_code is not null;

create index staging_products_origin_idx   on staging.products (origin);
create index staging_products_category_idx on staging.products (category_id);

-- ---------------------------------------------------------------------
-- staging.product_images
-- ---------------------------------------------------------------------
create table staging.product_images (
  id          uuid primary key default gen_random_uuid(),
  product_id  uuid        not null references staging.products(id) on delete cascade,
  url         text        not null,
  alt_ka      text,
  sort_order  integer     not null default 0,
  is_primary  boolean     not null default false,
  source      text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),

  constraint staging_product_images_url_is_https check (url ~ '^https://'),
  constraint staging_product_images_unique_url_per_product unique (product_id, url)
);

create unique index staging_product_images_one_primary
  on staging.product_images (product_id) where is_primary;

-- ---------------------------------------------------------------------
-- staging.product_attributes
-- ---------------------------------------------------------------------
create table staging.product_attributes (
  id          uuid primary key default gen_random_uuid(),
  product_id  uuid        not null references staging.products(id) on delete cascade,
  group_name  public.product_attribute_group not null,
  key_ka      text        not null,
  value_ka    text        not null,
  unit        text,
  sort_order  integer     not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),

  constraint staging_product_attributes_unique_key
    unique (product_id, group_name, key_ka)
);

-- ---------------------------------------------------------------------
-- staging.category_map
--
-- The missing piece the diff exposed: every one of the 3,755 new products
-- carries an Enza/Turkish category label (`Ev Tekstili`, `Koltuk`, `Sehpa`…)
-- and NONE of them matches a site category slug. 60 distinct values must be
-- mapped before those products can appear under any category.
--
-- This table is intentionally EMPTY on creation. It is a business decision,
-- not something the migration may guess.
-- ---------------------------------------------------------------------
create table staging.category_map (
  id                 uuid primary key default gen_random_uuid(),
  -- NULL means the master row carried no category at all (222 products);
  -- those still need a mapping, derived from the breadcrumb.
  source_category    text,
  source_subcategory text,
  target_slug        text,          -- a site top-level category slug
  target_sub_slug    text,          -- a subcategory slug within target_slug
  product_count      integer not null default 0,
  decided_by         text,
  decided_at         timestamptz,
  note               text,

  constraint staging_category_map_unique unique nulls not distinct (source_category, source_subcategory),
  constraint staging_category_map_target_format
    check (target_slug is null or target_slug ~ '^[a-z0-9-]+$'),
  constraint staging_category_map_sub_format
    check (target_sub_slug is null or target_sub_slug ~ '^[a-z0-9-]+$'),
  -- a subcategory without a parent category is meaningless
  constraint staging_category_map_sub_needs_parent
    check (target_sub_slug is null or target_slug is not null)
);

comment on table staging.category_map is
  'Enza source category → site category slug. Ships EMPTY: 60 source categories and 187 subcategories need owner sign-off before the 3,755 new products can be placed.';

create index staging_category_map_undecided_idx
  on staging.category_map (product_count desc) where target_slug is null;
