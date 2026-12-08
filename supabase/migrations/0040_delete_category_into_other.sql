-- =====================================================================
-- 0040 — DELETING A CATEGORY, AND WHERE ITS PRODUCTS GO
-- Enza Home Georgia · owner's request, 2026-12-02
--
-- The panel could already delete a category, but only an EMPTY one: anything
-- holding products refused with „37 პროდუქტია ამ კატეგორიაში — ჯერ
-- გადაიტანეთ სხვაგან". The owner asked for the obvious next step — delete it
-- and put the products somewhere — so this adds the somewhere, and does the
-- whole thing in one transaction.
--
-- 🔴 „სხვა" IS A SYSTEM CATEGORY AND CANNOT ITSELF BE DELETED. It is the
-- floor the products land on, so a panel that could delete it would leave the
-- next deletion with nowhere to go. `is_system` says so in the database
-- rather than in the screen, because the screen is not the thing that decides
-- what may be deleted.
--
-- 🔴 A TOP-LEVEL CATEGORY AND A SUBCATEGORY ARE NOT THE SAME DELETION, and
-- treating them alike would be the destructive reading of the request:
--
--   · deleting a TOP-LEVEL category leaves its products with no home at all,
--     so they move to „სხვა";
--   · deleting a SUBCATEGORY leaves its products exactly where they are —
--     inside their parent, which still exists — and only the slug that named
--     this row goes. Moving those 606 products out of „საძინებელი" and into
--     „სხვა" because a filter chip was removed would be a catastrophe nobody
--     asked for.
--
-- 🔴 BOTH `category_id` AND `admin_category_id` ARE REWRITTEN. The first is
-- what the spreadsheet said and the second is what a person chose (0031);
-- each carries `on delete restrict`, so a row still named by either one
-- cannot be deleted at all. The hand column is set as well as cleared, which
-- is what makes the move survive the next Product Master import — the same
-- reasoning as `move_category` (0033).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. which categories the panel may not delete
-- ---------------------------------------------------------------------
alter table public.product_categories
  add column if not exists is_system boolean not null default false;

comment on column public.product_categories.is_system is
  'True for categories the shop itself depends on — today only „სხვა", where the products of a deleted category land. The panel may rename and reorder them; it may not delete them.';

-- ---------------------------------------------------------------------
-- 2. „სხვა" — created once, adopted if it is already there
--
-- 🔴 CREATED HIDDEN, AND THAT IS NOT A CONTRADICTION. A product moved into a
-- hidden category disappears from the shop, which is the one thing this
-- migration exists to prevent — so `delete_category` turns it on in the same
-- transaction that puts the first product there. Until then it holds nothing,
-- and a visible category holding nothing is precisely the bug the owner
-- reported on 2026-12-02: a name in the menu whose page brings no products.
-- So it waits, empty and out of the way, and appears the moment it means
-- something.
-- ---------------------------------------------------------------------
insert into public.product_categories (slug, label_ka, label_en, parent_id, sort_order, is_active)
select 'other', 'სხვა', 'Other', null,
       coalesce((select max(sort_order) from public.product_categories
                  where parent_id is null), 0) + 10,
       false
 where not exists (select 1 from public.product_categories
                    where parent_id is null and slug = 'other');

update public.product_categories c
   set is_system = true,
       -- visible exactly when it holds something; re-running this migration
       -- must never hide a „სხვა" that products have already landed in
       is_active = exists (
         select 1 from public.products p
          where p.category_id = c.id or p.admin_category_id = c.id)
 where c.parent_id is null and c.slug = 'other';

-- ---------------------------------------------------------------------
-- 3. the deletion itself
-- ---------------------------------------------------------------------
create or replace function public.delete_category(p_category uuid, p_by text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_cat     public.product_categories;
  v_other   public.product_categories;
  v_moved   int := 0;
  v_unslug  int := 0;
  v_extras  int := 0;
begin
  select * into v_cat from public.product_categories where id = p_category;
  if v_cat.id is null then
    raise exception 'CATEGORY_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_cat.is_system then
    raise exception 'CATEGORY_IS_SYSTEM' using errcode = 'P0001';
  end if;
  -- a parent is deleted only after its children, so no product is ever left
  -- naming a subcategory whose page has gone
  if exists (select 1 from public.product_categories where parent_id = p_category) then
    raise exception 'HAS_CHILDREN' using errcode = 'P0001';
  end if;

  select * into v_other from public.product_categories
   where parent_id is null and slug = 'other' and is_system;
  if v_other.id is null then
    raise exception 'FALLBACK_MISSING' using errcode = 'P0001';
  end if;

  -- ---- the extra memberships (0027) simply end -----------------------
  -- the product keeps its own home, so nothing is lost by removing a
  -- membership in a category that is about to stop existing
  delete from public.product_extra_categories where category_id = p_category;
  get diagnostics v_extras = row_count;

  if v_cat.parent_id is null then
    -- ---- TOP LEVEL: the products have nowhere else to be ---------------
    -- the subcategory slugs go with it: they named rows under THIS category,
    -- and „სხვა" has none for them to mean anything in
    update public.products
       set category_id = v_other.id,
           admin_category_id = v_other.id,
           admin_subcategory_slugs = '{}'::text[],
           updated_at = now()
     where category_id = p_category or admin_category_id = p_category;
    get diagnostics v_moved = row_count;

    -- „სხვა" waits hidden while it is empty; the moment it holds a product it
    -- has to be on the site, or this deletion would have taken the products
    -- off the shop instead of rehoming them
    if v_moved > 0 and not v_other.is_active then
      update public.product_categories set is_active = true where id = v_other.id;
    end if;
  else
    -- ---- SUBCATEGORY: only the slug goes -------------------------------
    -- the products stay in the parent, which is still there. `array_remove`
    -- on BOTH columns, because the effective list is the hand one when it is
    -- set and the imported one otherwise — clearing only one would leave the
    -- slug showing through from the other.
    update public.products
       set subcategory_slugs = array_remove(coalesce(subcategory_slugs, '{}'::text[]), v_cat.slug),
           admin_subcategory_slugs = case
             when admin_subcategory_slugs is null then null
             else array_remove(admin_subcategory_slugs, v_cat.slug) end,
           updated_at = now()
     where v_cat.slug = any(coalesce(subcategory_slugs, '{}'::text[]))
        or v_cat.slug = any(coalesce(admin_subcategory_slugs, '{}'::text[]));
    get diagnostics v_unslug = row_count;

    -- a product whose HOME is somehow this row — impossible through the panel,
    -- which only ever sets a top-level home, but the column allows it and a
    -- foreign key would stop the delete
    update public.products
       set category_id = case when category_id = p_category then v_other.id else category_id end,
           admin_category_id = case when admin_category_id = p_category then v_other.id else admin_category_id end,
           updated_at = now()
     where category_id = p_category or admin_category_id = p_category;
    get diagnostics v_moved = row_count;
  end if;

  delete from public.product_categories where id = p_category;

  insert into public.audit_log
    (entity_type, entity_id, action, field, old_value, new_value, changed_by, reason)
  values ('category', v_cat.slug, 'DELETE', 'category', v_cat.label_ka, null, p_by,
          case when v_cat.parent_id is null
               then v_moved || ' პროდუქტი გადავიდა კატეგორიაში „სხვა"; '
                    || v_extras || ' დამატებითი წევრობა მოიხსნა'
               else v_unslug || ' პროდუქტს მოეხსნა ქვეკატეგორია; '
                    || v_extras || ' დამატებითი წევრობა მოიხსნა' end);

  return jsonb_build_object(
    'moved', v_moved, 'unslugged', v_unslug, 'extras', v_extras,
    'wasTopLevel', v_cat.parent_id is null, 'label', v_cat.label_ka);
end;
$$;

comment on function public.delete_category(uuid, text) is
  'Deletes a category and rehomes whatever pointed at it, in one transaction (owner''s request 2026-12-02). A top-level category sends its products to „სხვა"; a subcategory only loses its slug, because its products are in the parent and the parent stays. Refuses on a system category and on one that still has children.';

revoke all on function public.delete_category(uuid, text) from public, anon, authenticated;
