-- =====================================================================
-- 0039 — THE HAND-ADDED EXTRA CATEGORIES REACH THE SHOP
-- Enza Home Georgia · owner's report, 2026-12-02
--
-- 0027 gave the panel „დამატებითი კატეგორიები" and the screen says, in so
-- many words, „პროდუქტი მთავარის გარდა სხვა კატეგორიებშიც გამოჩნდება".
-- It never did. `product_extra_categories` was written by the panel and read
-- by NOTHING on the storefront: every listing filters on
-- `effective_category_id`, which is the product's single home, so 368 rows
-- across 358 visible products — every one of them added by hand on
-- 2026-11-27 — were invisible to customers.
--
-- 🔴 WHY A VIEW AND NOT A COLUMN ON `products`. The rule „which listings does
-- this membership put the product in" has to be known in two places: the
-- storefront read and the menu counts. Written twice it drifts, and a count
-- that disagrees with its own listing is this project's most expensive bug
-- (the shop once offered „მარაგშია (116)" over a shelf of 794). Stated once,
-- here, both read it.
--
-- 🔴 A SUBCATEGORY MEMBERSHIP IMPLIES ITS PARENT. Every row in production
-- names a SUBcategory (coffee-tables, dining-tables, tv-stands …), and a
-- subcategory page listing 65 products under a parent page listing none would
-- be broken in the other direction. A home product in `tables/kitchen-tables`
-- already appears on `/products/tables`, because the listing filters the
-- parent id; an extra membership now behaves identically.
--
-- 🔴 NOTHING IS MOVED AND NOTHING IS OVERWRITTEN. `products.category_id`,
-- `effective_category_id` and `effective_subcategory_slugs` are untouched, so
-- the breadcrumb, the canonical URL and the SEO description still have exactly
-- one answer for „which category is this product in".
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. the rule, stated once
--
-- `security_invoker = true`, like every other customer-facing view here, so
-- the reader's own RLS applies: `product_extra_categories_public_read` (0027)
-- already restricts an anonymous visitor to rows whose product is visible and
-- active.
-- ---------------------------------------------------------------------
-- 🔴 `product_slug` IS THE COLUMN THE APPLICATION COMPARES, AND IT IS LAST
-- FOR A REASON. A product has two identities: `products.id`, the uuid the
-- database joins on, and `products.slug`, the URL segment — which is what the
-- storefront calls `Product.id`, because /p/<slug> is the product's address.
-- The first version of this view published only the uuid, and the listing
-- filter compared it against the slug: it matched nothing, every page stayed
-- empty, and no read failed — found only by serving the built site and
-- counting the cards. `create or replace view` may only APPEND columns, so the
-- slug joins the end rather than replacing the uuid, which the counts view
-- below still joins on.
create or replace view public.v_product_extra_listings
  with (security_invoker = true) as
-- a top-level extra category is a category listing
select e.product_id,
       x.slug        as category_slug,
       null::text    as subcategory_slug,
       p.slug        as product_slug
  from public.product_extra_categories e
  join public.product_categories x on x.id = e.category_id
  join public.products p           on p.id = e.product_id
 where x.parent_id is null
union
-- a subcategory extra puts the product on its PARENT's listing …
select e.product_id,
       par.slug,
       null::text,
       p.slug
  from public.product_extra_categories e
  join public.product_categories x   on x.id = e.category_id
  join public.product_categories par on par.id = x.parent_id
  join public.products p             on p.id = e.product_id
union
-- … and on its own
select e.product_id,
       par.slug,
       x.slug,
       p.slug
  from public.product_extra_categories e
  join public.product_categories x   on x.id = e.category_id
  join public.product_categories par on par.id = x.parent_id
  join public.products p             on p.id = e.product_id;

comment on view public.v_product_extra_listings is
  'Which listing each hand-added extra category membership puts a product on. product_slug is the identifier the storefront matches on (Product.id is the slug, not the uuid); product_id is kept for SQL joins. A top-level extra is a category listing; a subcategory extra is both its parent category and itself. The single definition read by the storefront AND by v_category_counts. Says nothing about the product home: products.category_id is unaffected.';

grant select on public.v_product_extra_listings to anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. the menu and sidebar numbers, over the same rule
--
-- `union` and not `union all` between the home and the extra halves: a
-- product whose home is `tables` and which also carries an extra membership in
-- one of that category's subcategories must be counted once on
-- /products/tables, not twice.
--
-- `is_visible and is_active` stays explicit rather than leaning on the RLS the
-- extras view inherits: an admin read with the service role bypasses RLS, and
-- a count that changes depending on who asks is not a count.
-- ---------------------------------------------------------------------
create or replace view public.v_category_counts
  with (security_invoker = true) as
with listed as (
  select p.id as product_id, c.slug as category_slug, null::text as subcategory_slug
    from public.products p
    join public.product_categories c on c.id = p.effective_category_id
   where p.is_visible and p.is_active
  union
  select p.id, c.slug, s.sub
    from public.products p
    join public.product_categories c on c.id = p.effective_category_id
   cross join lateral unnest(coalesce(p.effective_subcategory_slugs, '{}'::text[])) as s(sub)
   where p.is_visible and p.is_active
  union
  select p.id, x.category_slug, x.subcategory_slug
    from public.v_product_extra_listings x
    join public.products p on p.id = x.product_id
   where p.is_visible and p.is_active
)
select null::text as category_slug, null::text as subcategory_slug, count(*)::int as n
  from public.products p
 where p.is_visible and p.is_active
union all
select category_slug, null::text, count(*)::int
  from listed
 where subcategory_slug is null
 group by category_slug
union all
select category_slug, subcategory_slug, count(*)::int
  from listed
 where subcategory_slug is not null
 group by category_slug, subcategory_slug;

comment on view public.v_category_counts is
  'Menu/sidebar product counts. Home membership comes from the EFFECTIVE category (0031) so a hand move is reflected everywhere at once; the hand-added extra categories come from v_product_extra_listings (0039) so a count can never disagree with the listing it labels. A NULL category is the catalogue total; a NULL subcategory is the category total.';

grant select on public.v_category_counts to anon, authenticated;
