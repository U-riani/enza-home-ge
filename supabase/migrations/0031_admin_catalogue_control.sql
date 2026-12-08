-- =====================================================================
-- 0031 — THE OWNER'S CONTROL OVER CATEGORIES AND PHOTOGRAPHS
-- Enza Home Georgia · owner's requests of 2026-11-12
--
-- Three things were asked for after the owner used the panel for real:
--
--   1. manage the categories themselves — create, rename, remove;
--   2. move a product into a different category;
--   3. replace a product's photograph.
--
-- (1) needs no new table: `product_categories` has existed since 0001 and
-- already carries `label_ka`, `sort_order`, `is_active` and the parent
-- link. What it needed was a WRITER, and the guards around deleting a
-- category that still has products in it — both of which are already in
-- the schema as `on delete restrict`, so the admin screen's job is to
-- explain the refusal rather than to prevent it.
--
-- (2) and (3) need columns, and WHICH columns is the whole decision:
--
-- 🔴 THE EXCEL PRODUCT MASTER OVERWRITES BOTH OF THESE. `apply_product_master`
-- (0010, lines 282-285) writes `category_id` and `subcategory_slugs`
-- whenever the spreadsheet names a category. So a person who moves a sofa
-- by hand into „საძინებელი" would see it move back on the next upload —
-- silently, with nothing in the panel to show why.
--
-- The fix is the one 0027 already established for text: the hand decision
-- lives in a column NO IMPORTER WRITES, and it wins at read time.
--
--   · `admin_category_id`        — the home category a person chose
--   · `admin_subcategory_slugs`  — the sub-level they chose with it
--   · `admin_image_url`          — the photograph they uploaded or pasted
--
-- WHY GENERATED COLUMNS AND NOT APPLICATION CODE. A listing asks Postgres
-- „which products are in this category" through PostgREST, as
-- `category_id=eq.<id>`. A rule that lives only in TypeScript cannot be
-- put into that filter, so a moved product would keep appearing in its old
-- category's listing while showing the new one on its page — the exact
-- „one screen disagrees with another" failure `assemble()` was built to
-- make impossible. `effective_category_id` is the rule itself, stored and
-- indexed, so the filter, the page and the sitemap cannot drift apart.
--
-- NULL MEANS „NO DECISION", AN EMPTY ARRAY MEANS „NONE". Restoring a
-- product to what the importers said is `admin_subcategory_slugs = null`;
-- a person who deliberately wants no subcategory sets `{}`. `coalesce`
-- keeps those two apart, which a `nullif`-style trick would not.
--
-- Nothing here changes what the site renders today: every new column is
-- null on every row, so each generated column equals the base column it
-- falls back to.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. where a hand decision lives
-- ---------------------------------------------------------------------
alter table public.products
  add column if not exists admin_category_id uuid
    references public.product_categories(id) on delete restrict;

comment on column public.products.admin_category_id is
  'The home category a person chose in the admin panel. NO IMPORTER WRITES THIS — that is what makes the move survive the next Excel upload. Null = follow category_id.';

alter table public.products
  add column if not exists admin_subcategory_slugs text[];

comment on column public.products.admin_subcategory_slugs is
  'Subcategory slugs chosen by hand. Null = follow subcategory_slugs; {} = deliberately none. Admin only.';

alter table public.products
  add column if not exists admin_image_url text;

alter table public.products
  drop constraint if exists products_admin_image_is_https;
alter table public.products
  add constraint products_admin_image_is_https
  check (admin_image_url is null or admin_image_url ~ '^https://');

comment on column public.products.admin_image_url is
  'A photograph set by hand: an upload in the panel, or a pasted https URL. Shown FIRST, ahead of product_images. Admin only, so an import cannot replace it. Null = use product_images as they are.';

-- ---------------------------------------------------------------------
-- 2. the rule, stored once
--
-- `stored` rather than `virtual`: PostgREST filters and the indexes below
-- both need a real column, and this is read on every listing request.
-- ---------------------------------------------------------------------
alter table public.products
  add column if not exists effective_category_id uuid
  generated always as (coalesce(admin_category_id, category_id)) stored;

comment on column public.products.effective_category_id is
  'The category this product is actually in: the hand decision when there is one, otherwise the importers''. Every listing filter and every page reads THIS, never category_id.';

alter table public.products
  add column if not exists effective_subcategory_slugs text[]
  generated always as (coalesce(admin_subcategory_slugs, subcategory_slugs)) stored;

comment on column public.products.effective_subcategory_slugs is
  'Subcategories as actually published — the hand decision when there is one. The sidebar filter reads THIS.';

-- the filters that run on every category page
create index if not exists products_effective_category_idx
  on public.products (effective_category_id) where is_visible and is_active;

create index if not exists products_effective_subcategories_idx
  on public.products using gin (effective_subcategory_slugs);

-- ---------------------------------------------------------------------
-- 3. categories: what the admin screen needs in order to be honest
--
-- A category may not be removed while anything still points at it — that
-- was already true through `on delete restrict`, and `admin_category_id`
-- above joins the same rule. This view is what lets the screen say WHY
-- instead of handing the owner a Postgres foreign-key message.
-- ---------------------------------------------------------------------
create or replace view public.v_admin_categories as
select
  c.id,
  c.parent_id,
  c.slug,
  c.label_ka,
  c.sort_order,
  c.is_active,
  p.slug  as parent_slug,
  p.label_ka as parent_label,
  (select count(*) from public.product_categories k where k.parent_id = c.id)::int
    as child_count,
  (select count(*) from public.products pr where pr.effective_category_id = c.id)::int
    as product_count,
  (select count(*) from public.products pr where pr.category_id = c.id)::int
    as import_count,
  (select count(*) from public.product_extra_categories x where x.category_id = c.id)::int
    as extra_count
from public.product_categories c
left join public.product_categories p on p.id = c.parent_id;

comment on view public.v_admin_categories is
  'The category tree with everything that would block a deletion, counted. `product_count` is what the site shows in it; `import_count` is what the spreadsheet still points at, which can differ once products have been moved by hand.';

revoke all on public.v_admin_categories from anon, authenticated, public;
grant select on public.v_admin_categories to service_role;

-- ---------------------------------------------------------------------
-- 4. the counts the menu and the sidebar show
--
-- 🔴 WITHOUT THIS, A MOVE IS HALF-APPLIED. `v_category_counts` (0005)
-- joins on `p.category_id` and unnests `p.subcategory_slugs`, so a sofa
-- moved by hand into „საძინებელი" would be listed under the new category
-- while the number beside it kept counting it under the old one — and the
-- counts are rendered in the header of every page on the site.
--
-- Recreated here reading the generated columns instead. Nothing else
-- about it changes: same name, same three branches, same
-- `security_invoker`, so hidden products stay uncounted for everyone.
-- ---------------------------------------------------------------------
create or replace view public.v_category_counts
  with (security_invoker = true) as
select null::text as category_slug,
       null::text as subcategory_slug,
       count(*)::int as n
  from public.products p
 where p.is_visible and p.is_active
union all
select c.slug, null::text, count(*)::int
  from public.products p
  join public.product_categories c on c.id = p.effective_category_id
 where p.is_visible and p.is_active
 group by c.slug
union all
select c.slug, s.sub, count(*)::int
  from public.products p
  join public.product_categories c on c.id = p.effective_category_id
  cross join lateral unnest(coalesce(p.effective_subcategory_slugs, '{}'::text[])) as s(sub)
 where p.is_visible and p.is_active
 group by c.slug, s.sub;

comment on view public.v_category_counts is
  'Menu/sidebar product counts, from the EFFECTIVE category (0031) so a hand move is reflected everywhere at once. A NULL category is the catalogue total; a NULL subcategory is the category total.';

grant select on public.v_category_counts to anon, authenticated;
