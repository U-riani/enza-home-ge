-- =====================================================================
-- LOAD THE STAGING CATALOGUE
-- Run AFTER 0001 and 0002, with psql, from the repository root:
--
--   psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/seed/load_staging.sql
--
-- Idempotent: truncates staging first, so it can be re-run after the
-- category map is filled in.
--
-- The CSVs are produced by:
--   python3 supabase/checks/0002_build_staging_seed.py
-- =====================================================================

begin;

truncate staging.product_attributes,
         staging.product_images,
         staging.products,
         staging.category_map,
         staging.product_categories
restart identity cascade;

-- ---------------------------------------------------------------------
-- 1. categories — parents first, then children resolved by parent_slug
-- ---------------------------------------------------------------------
create temporary table _cat (
  parent_slug text,
  slug        text,
  label_ka    text,
  sort_order  integer
) on commit drop;

\copy _cat (parent_slug, slug, label_ka, sort_order) from 'supabase/seed/product_categories.csv' with (format csv, header true)

insert into staging.product_categories (parent_id, slug, label_ka, sort_order)
select null, slug, label_ka, sort_order
from _cat where parent_slug = '' or parent_slug is null;

insert into staging.product_categories (parent_id, slug, label_ka, sort_order)
select p.id, c.slug, c.label_ka, c.sort_order
from _cat c
join staging.product_categories p
  on p.slug = c.parent_slug and p.parent_id is null
where c.parent_slug <> '';

-- ---------------------------------------------------------------------
-- 2. products
-- ---------------------------------------------------------------------
create temporary table _prod (
  slug               text,
  sku                text,
  apex_product_code  text,
  name_ka            text,
  subtitle_ka        text,
  description_ka     text,
  brand              text,
  collection         text,
  colour_ka          text,
  category_slug      text,
  subcategory_slugs  text,
  is_visible         boolean,
  is_active          boolean,
  is_new             boolean,
  is_featured        boolean,
  badge_ka           text,
  source_name        text,
  discontinued       boolean,
  source_category    text,
  source_subcategory text,
  origin             text
) on commit drop;

\copy _prod from 'supabase/seed/products.csv' with (format csv, header true)

insert into staging.products (
  slug, sku, apex_product_code, name_ka, subtitle_ka, description_ka,
  brand, collection, colour_ka, category_id, subcategory_slugs,
  is_visible, is_active, is_new, is_featured, badge_ka,
  source_name, discontinued, source_category, source_subcategory, origin
)
select
  p.slug, p.sku,
  nullif(p.apex_product_code, ''),
  p.name_ka,
  nullif(p.subtitle_ka, ''),
  nullif(p.description_ka, ''),
  nullif(p.brand, ''),
  nullif(p.collection, ''),
  nullif(p.colour_ka, ''),
  c.id,                                   -- null for the 3,755 unmapped rows
  p.subcategory_slugs::text[],
  p.is_visible, p.is_active, p.is_new, p.is_featured,
  nullif(p.badge_ka, ''),
  nullif(p.source_name, ''),
  p.discontinued,
  nullif(p.source_category, ''),
  nullif(p.source_subcategory, ''),
  p.origin
from _prod p
left join staging.product_categories c
  on c.slug = p.category_slug and c.parent_id is null;

-- ---------------------------------------------------------------------
-- 3. images
-- ---------------------------------------------------------------------
create temporary table _img (
  product_slug text,
  url          text,
  sort_order   integer,
  is_primary   boolean,
  source       text
) on commit drop;

\copy _img from 'supabase/seed/product_images.csv' with (format csv, header true)

insert into staging.product_images (product_id, url, sort_order, is_primary, source)
select pr.id, i.url, i.sort_order, i.is_primary, nullif(i.source, '')
from _img i
join staging.products pr on pr.slug = i.product_slug;

-- ---------------------------------------------------------------------
-- 4. attributes
-- ---------------------------------------------------------------------
create temporary table _attr (
  product_slug text,
  group_name   text,
  key_ka       text,
  value_ka     text,
  sort_order   integer
) on commit drop;

\copy _attr from 'supabase/seed/product_attributes.csv' with (format csv, header true)

insert into staging.product_attributes (product_id, group_name, key_ka, value_ka, sort_order)
select pr.id, a.group_name::public.product_attribute_group, a.key_ka, a.value_ka, a.sort_order
from _attr a
join staging.products pr on pr.slug = a.product_slug;

-- ---------------------------------------------------------------------
-- 5. category_map skeleton — every row UNDECIDED on purpose
-- ---------------------------------------------------------------------
create temporary table _map (
  source_category    text,
  source_subcategory text,
  target_slug        text,
  target_sub_slug    text,
  product_count      integer
) on commit drop;

\copy _map from 'supabase/seed/category_map.csv' with (format csv, header true)

insert into staging.category_map
  (source_category, source_subcategory, target_slug, target_sub_slug, product_count)
select nullif(source_category, ''), nullif(source_subcategory, ''),
       nullif(target_slug, ''),     nullif(target_sub_slug, ''),
       product_count
from _map;

commit;

-- =====================================================================
-- POST-LOAD VERIFICATION — expected values are in DIFF-0002.md
-- =====================================================================
select 'products'        as table, count(*) from staging.products
union all select 'images',      count(*) from staging.product_images
union all select 'attributes',  count(*) from staging.product_attributes
union all select 'categories',  count(*) from staging.product_categories
union all select 'category_map',count(*) from staging.category_map;

select origin, count(*) from staging.products group by origin order by origin;

-- every live URL must survive: expected exactly 600 LIVE_600 rows, each with a
-- slug that still ends in its own SKU (the invariant the 600 ids were built on)
select
  count(*) filter (where origin = 'LIVE_600')                              as live_rows,
  count(*) filter (where origin = 'LIVE_600' and slug not like '%' || sku) as live_slug_broken;

-- products still without a category (expected: 3755 until category_map is filled)
select count(*) as unplaced_products
from staging.products where category_id is null;

-- the work queue, largest first
select source_category, source_subcategory, product_count
from staging.category_map
where target_slug is null
order by product_count desc
limit 20;
