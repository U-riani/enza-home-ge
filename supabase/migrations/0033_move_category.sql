-- =====================================================================
-- 0033 — MOVING A CATEGORY, AND COUNTING WHAT IS INSIDE A SUBCATEGORY
-- Enza Home Georgia · owner's request, 2026-11-14
--
-- The panel can rename, hide and delete a category but not MOVE one. The
-- owner asked for the same „where does it go" selector the create form has,
-- on every row. Doing that honestly turned out to need the database, for a
-- reason that is not obvious from the screen:
--
-- 🔴 HOW A PRODUCT BELONGS TO A CATEGORY (measured on the live catalogue,
--    2026-11-14: 3,204 products, 11 top-level categories, 57 subcategories).
--
--      `products.category_id` ALWAYS names a TOP-LEVEL category — zero
--      products point at a subcategory. Subcategory membership is the slug
--      array `subcategory_slugs`, and all 1,980 products that have one name a
--      real subcategory of their own category.
--
--    The storefront reads it the same way: a category page asks for
--    `effective_category_id = <top>`, a subcategory page adds
--    `effective_subcategory_slugs cs {<sub>}`.
--
--    So changing `parent_id` ALONE silently empties the shop:
--
--      · a TOP-LEVEL category moved under another one takes its products with
--        it into a row that is no longer top-level. `/products/rugs` stops
--        being a route and `/products/textile/rugs` finds nothing, because
--        those 16 products still say „my category is rugs". They vanish from
--        every menu and listing on the site;
--      · a SUBCATEGORY moved to another parent leaves its products behind.
--        Move „bedding" (606 products) from „textile" to „bedroom" and
--        `/products/bedroom/bedding` is empty while textile's sidebar quietly
--        loses a 606-product filter.
--
--    Neither shows an error anywhere. So a move REWRITES THE PRODUCTS TOO,
--    and that cannot be two requests from a browser: a move applied with the
--    products half-rewritten is exactly the invisible state above. One
--    function, one transaction.
--
-- 🔴 THE PRODUCTS ARE REWRITTEN THROUGH `admin_category_id` /
--    `admin_subcategory_slugs`, never the base columns. Writing
--    `category_id` would be undone by the next Excel import and the move
--    would silently revert. The consequence is the one AUTHORITY.md already
--    states — these products now outrank the spreadsheet for good — and the
--    screen says so before the owner saves.
--
-- SECOND, PRE-EXISTING BUG FIXED HERE. `v_admin_categories.product_count`
-- counts products whose `effective_category_id` IS the row, which for a
-- subcategory is always zero. Two consequences, both live until now: the
-- panel printed „0 პროდუქტი" on all 57 subcategories, and `deleteCategory`
-- checks that same number — so a subcategory holding 606 products could be
-- deleted with nothing to stop it, orphaning every one of their slug
-- references. `member_count` is the real figure and the delete guard now
-- reads it.
-- =====================================================================

-- ---------------------------------------------------------------------
-- what is really inside a subcategory
--
-- 0031's view with ONE column appended — `create or replace` can only append,
-- and the rest is copied unchanged.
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
    as extra_count,
  /**
   * Products that name this row as their SUBcategory, inside their own
   * category. Zero for a top-level row, where `product_count` is the figure
   * that means something.
   *
   * The parent is part of the condition on purpose: a slug is unique only
   * within its level, so counting the slug alone would add up two different
   * subcategories that happen to share a name.
   */
  case
    when c.parent_id is null then 0
    else (
      select count(*) from public.products pr
       where pr.effective_category_id = c.parent_id
         and c.slug = any(coalesce(pr.effective_subcategory_slugs, '{}'::text[]))
    )::int
  end as member_count
from public.product_categories c
left join public.product_categories p on p.id = c.parent_id;

comment on view public.v_admin_categories is
  'The category tree with everything that would block a deletion, counted. `product_count` is what the site shows in a TOP-LEVEL category; `member_count` is what a SUBCATEGORY actually holds (products point at a top-level category and carry subcategory slugs, so product_count is always 0 on a subcategory row); `import_count` is what the spreadsheet still points at.';

revoke all on public.v_admin_categories from anon, authenticated, public;
grant select on public.v_admin_categories to service_role;

-- ---------------------------------------------------------------------
-- the move
-- ---------------------------------------------------------------------
create or replace function public.move_category(
  p_category uuid, p_parent uuid, p_by text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_cat        public.product_categories;
  v_parent     public.product_categories;
  v_old_parent uuid;
  v_old_label  text;
  v_new_label  text;
  v_moved      int := 0;
  v_sort       int;
begin
  select * into v_cat from public.product_categories where id = p_category;
  if v_cat.id is null then
    raise exception 'CATEGORY_NOT_FOUND' using errcode = 'P0001';
  end if;

  v_old_parent := v_cat.parent_id;
  if v_old_parent is not distinct from p_parent then
    return jsonb_build_object('moved', 0, 'unchanged', true);
  end if;

  if p_parent is not null then
    if p_parent = p_category then
      raise exception 'CATEGORY_OWN_PARENT' using errcode = 'P0001';
    end if;
    select * into v_parent from public.product_categories where id = p_parent;
    if v_parent.id is null then
      raise exception 'PARENT_NOT_FOUND' using errcode = 'P0001';
    end if;
    -- the tree is two levels deep everywhere: the routes, the menus and the
    -- breadcrumbs all assume it, so a third level would be a category nothing
    -- on the site could draw
    if v_parent.parent_id is not null then
      raise exception 'PARENT_IS_SUBCATEGORY' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.product_categories where parent_id = p_category) then
      raise exception 'HAS_CHILDREN' using errcode = 'P0001';
    end if;
  end if;

  -- one slug per level (0001's constraint); checked here so the refusal can
  -- name the category in the way instead of quoting a constraint
  if exists (
    select 1 from public.product_categories
     where slug = v_cat.slug and id <> p_category
       and parent_id is not distinct from p_parent
  ) then
    raise exception 'SLUG_TAKEN' using errcode = 'P0001';
  end if;

  -- -------------------------------------------------------------------
  -- the products follow the category, or they disappear from the site
  -- -------------------------------------------------------------------
  if v_old_parent is null then
    /**
     * TOP-LEVEL → a subcategory of p_parent.
     *
     * Its products say „my category is this row", which is about to stop
     * being a top-level category, so they move up to the new parent and take
     * this row's slug as their subcategory.
     *
     * The slug list is REPLACED rather than appended to: a category with
     * children cannot be moved (refused above), so this row has no
     * subcategories and whatever slugs its products carried named nothing.
     */
    update public.products pr
       set admin_category_id = p_parent,
           admin_subcategory_slugs = array[v_cat.slug]
     where pr.effective_category_id = p_category;
    get diagnostics v_moved = row_count;

  elsif p_parent is null then
    /**
     * SUBCATEGORY → top level.
     *
     * The products are in the OLD parent and carry this row's slug. They
     * become products of this row itself, with no subcategory — it has none,
     * because a category with children cannot be moved here.
     */
    update public.products pr
       set admin_category_id = p_category,
           admin_subcategory_slugs = array[]::text[]
     where pr.effective_category_id = v_old_parent
       and v_cat.slug = any(coalesce(pr.effective_subcategory_slugs, '{}'::text[]));
    get diagnostics v_moved = row_count;

  else
    /**
     * SUBCATEGORY → another parent. The products change category and keep
     * their slugs, this row's among them, so the same subcategory page under
     * the new parent finds exactly the same products.
     */
    update public.products pr
       set admin_category_id = p_parent
     where pr.effective_category_id = v_old_parent
       and v_cat.slug = any(coalesce(pr.effective_subcategory_slugs, '{}'::text[]));
    get diagnostics v_moved = row_count;
  end if;

  -- last in its new level, rather than keeping a position that means nothing
  -- there — and never colliding with a sibling's order
  select coalesce(max(sort_order), 0) + 10 into v_sort
    from public.product_categories
   where parent_id is not distinct from p_parent and id <> p_category;

  update public.product_categories
     set parent_id = p_parent, sort_order = v_sort
   where id = p_category;

  select label_ka into v_old_label from public.product_categories where id = v_old_parent;
  select label_ka into v_new_label from public.product_categories where id = p_parent;

  insert into public.audit_log
    (entity_type, entity_id, action, field, old_value, new_value, changed_by, reason)
  values ('category', v_cat.slug, 'MOVE', 'parent_id',
          coalesce(v_old_label, 'ზედა დონე'), coalesce(v_new_label, 'ზედა დონე'),
          p_by,
          case when v_moved > 0
               then v_moved || ' პროდუქტი გადაინაცვლა კატეგორიასთან ერთად'
               else null end);

  return jsonb_build_object('moved', v_moved, 'unchanged', false);
end;
$$;

comment on function public.move_category(uuid, uuid, text) is
  'Moves a category between parents (owner''s request 2026-11-14) and rewrites the products that would otherwise fall off the site, in one transaction. Products are rewritten through the admin_* override columns, so the next import cannot undo the move.';

revoke all on function public.move_category(uuid, uuid, text)
  from public, anon, authenticated;
