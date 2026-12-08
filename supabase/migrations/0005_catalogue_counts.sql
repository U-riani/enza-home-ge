-- =====================================================================
-- 0005 — CATEGORY COUNTS
-- Enza Home Georgia · Phase 2, step 3
--
-- The header menus, the mobile drawer and the listing sidebar all show
-- "how many products are in this category". The root layout used to get
-- those numbers by loading the entire catalogue and counting it in JS —
-- on every page of the site, including pages with no products on them at
-- all, and on every ISR revalidation.
--
-- That made one upstream wobble a site-wide outage: twenty-six requests
-- per render, for five numbers. The counting belongs in the database.
--
-- `security_invoker` keeps the view honest: it counts exactly the rows the
-- caller is allowed to see, so hidden products are not counted for anyone.
-- =====================================================================

create view public.v_category_counts
  with (security_invoker = true) as
-- whole catalogue
select null::text as category_slug,
       null::text as subcategory_slug,
       count(*)::int as n
  from public.products p
 where p.is_visible and p.is_active
union all
-- per category
select c.slug, null::text, count(*)::int
  from public.products p
  join public.product_categories c on c.id = p.category_id
 where p.is_visible and p.is_active
 group by c.slug
union all
-- per subcategory, counted once per product per subcategory
select c.slug, s.sub, count(*)::int
  from public.products p
  join public.product_categories c on c.id = p.category_id
  cross join lateral unnest(coalesce(p.subcategory_slugs, '{}'::text[])) as s(sub)
 where p.is_visible and p.is_active
 group by c.slug, s.sub;

comment on view public.v_category_counts is
  'Menu/sidebar product counts. A NULL category is the catalogue total; a NULL subcategory is the category total.';

grant select on public.v_category_counts to anon, authenticated;
