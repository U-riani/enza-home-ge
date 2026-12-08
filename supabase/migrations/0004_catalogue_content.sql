-- =====================================================================
-- 0004 — CATALOGUE CONTENT
-- Enza Home Georgia · Phase 2, step 2
--
-- Closes a fidelity gap found while preparing the frontend switch.
--
-- The 600 products currently served from src/data/products.ts carry five
-- kinds of content that 0001 gave no home to:
--
--     features    440 products
--     colors      600 products   (name + hex, drives the swatches)
--     dimensions  561 products
--     specs       563 products
--     video       133 products
--
-- `product_attributes` already covers dimensions and specs, but nothing
-- covered colour swatches, feature bullets or video. Switching the storefront
-- to Supabase without this migration would have silently dropped all five.
--
-- Colour needs its own table rather than an attribute row because a swatch is
-- a pair — a Georgian name and a hex value — and `product_attributes` stores a
-- single text value.
-- =====================================================================

-- ---------------------------------------------------------------------
-- products: video and feature bullets
-- ---------------------------------------------------------------------
alter table public.products
  add column if not exists video_url   text,
  add column if not exists features_ka text[] not null default '{}';

alter table staging.products
  add column if not exists video_url   text,
  add column if not exists features_ka text[] not null default '{}';

comment on column public.products.video_url is
  'Verified product video, bound to this exact SKU. Never another product''s video.';
comment on column public.products.features_ka is
  'Short Georgian feature bullets shown under the product name.';

alter table public.products
  add constraint products_video_url_https
  check (video_url is null or video_url ~ '^https://');

-- ---------------------------------------------------------------------
-- product_colors — the swatch strip on the product page
-- ---------------------------------------------------------------------
create table public.product_colors (
  id          uuid primary key default gen_random_uuid(),
  product_id  uuid        not null references public.products(id) on delete cascade,
  name_ka     text        not null,
  hex         text        not null,
  sort_order  integer     not null default 0,
  created_at  timestamptz not null default now(),

  constraint product_colors_name_not_blank check (length(btrim(name_ka)) > 0),
  constraint product_colors_hex_format     check (hex ~* '^#[0-9a-f]{6}$'),
  constraint product_colors_unique_per_product unique (product_id, name_ka)
);

comment on table public.product_colors is
  'Colour options as published: a Georgian name and the swatch hex. Never inferred from an image.';

create index product_colors_product_idx on public.product_colors (product_id, sort_order);

create table staging.product_colors (
  id          uuid primary key default gen_random_uuid(),
  product_id  uuid        not null references staging.products(id) on delete cascade,
  name_ka     text        not null,
  hex         text        not null,
  sort_order  integer     not null default 0,
  created_at  timestamptz not null default now(),
  constraint staging_product_colors_hex_format check (hex ~* '^#[0-9a-f]{6}$'),
  constraint staging_product_colors_unique     unique (product_id, name_ka)
);

create index staging_product_colors_product_idx on staging.product_colors (product_id, sort_order);

-- ---------------------------------------------------------------------
-- RLS — same rule as every other catalogue table: readable only when the
-- product itself is readable.
-- ---------------------------------------------------------------------
alter table public.product_colors enable row level security;

create policy product_colors_public_read
  on public.product_colors for select
  to anon, authenticated
  using (exists (
    select 1 from public.products p
    where p.id = product_colors.product_id
      and p.is_visible and p.is_active
  ));
