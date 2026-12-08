-- =====================================================================
-- 0034 — GROUPING THE VARIANTS THAT CAN BE GROUPED SAFELY
-- Enza Home Georgia · owner's request, 2026-11-14
--
-- The owner asked that every product in the catalogue be grouped
-- automatically, so one item stops appearing as several cards. This function
-- does as much of that as the data allows — and the honest part of this
-- migration is how much it refuses to do.
--
-- MEASURED ON THE LIVE CATALOGUE, 2026-11-14 (3,204 visible products):
--
--   name-stem families with 2+ products ............ 390  (1,833 products)
--   …of which collapsing would HIDE a product ...... 201  same size AND colour
--   …with a member that has neither size nor colour . 86  nothing to pick
--   …spanning several categories (collection names) . 31  „legato" = 42
--                                                         products in 3
--                                                         categories: a
--                                                         wardrobe, a bed and
--                                                         a chest
--   …spanning several subcategories ................. 32
--   …safe to group ................................... 40
--
-- „NOAH ზეწარი 100x200" exists FIVE times — same name, same size, no colour
-- on any of them. „საშინაო ტექსტილი" is 49 unrelated products sharing a
-- generic phrase. Grouping by name alone would collapse 1,833 products onto
-- 390 cards and take about 1,443 products out of the shop, most of them not
-- variants of anything.
--
-- So this groups only families where EVERY condition below holds, and leaves
-- the rest to the panel, one click each:
--
--   1. two or more products sharing a name stem (the name with its own size
--      and any NNNxNNN token removed);
--   2. all in the same category AND the same subcategories — a family that
--      spans two is a collection name, not an item;
--   3. every member has a size or a colour, so there is something to pick;
--   4. no two members share the same (size, colour) — otherwise the pickers
--      cannot tell them apart and one would vanish;
--   5. if the sizes differ, EVERY member has a size; likewise for colours.
--      Without this the catalogue's „essentials სააბაზანო ჩუსტები" families
--      qualify, where one of the three products has no size at all: its pair
--      is unique, but an empty value is never offered as a chip and nothing
--      would lead to it;
--   6. nobody has grouped any of them by hand already — a person's decision
--      is never overwritten;
--   7. at least one axis has two distinct values, or there is no picker to
--      walk and the family does nothing.
--
-- The values are read THROUGH `admin_overrides`, so a size or name corrected
-- in the panel is what the grouping sees, exactly as the storefront does.
--
-- Re-runnable and idempotent: run it again after an Excel import and it picks
-- up whatever the import added, without touching what is already grouped.
--
-- The group key is the family's address — „legato · bedroom/nightstands" —
-- and not the bare stem; see the note on `families` below for the merge that
-- taught us the difference.
-- =====================================================================

create or replace function public.autogroup_variants(
  p_by text default 'autogroup', p_dry boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_families int := 0;
  v_products int := 0;
  v_examples jsonb;
begin
  create temporary table if not exists _autogroup_pick (
    id uuid primary key, sku text, stem text
  ) on commit drop;
  delete from _autogroup_pick;

  with merged as (
    select
      p.id,
      p.sku,
      p.effective_category_id as cat,
      coalesce(p.effective_subcategory_slugs, '{}'::text[]) as subs,
      p.variant_group,
      -- the panel's correction wins, exactly as `assemble()` reads it
      btrim(coalesce(p.admin_overrides->'name_ka'->>'value', p.name_ka)) as nm,
      btrim(coalesce(p.admin_overrides->'size'->>'value', p.size, '')) as sz,
      btrim(coalesce(p.admin_overrides->'colour_ka'->>'value', p.colour_ka, '')) as col
    from public.products p
    where p.is_visible and p.is_active
  ),
  stemmed as (
    select
      m.*,
      btrim(
        regexp_replace(
          regexp_replace(
            case when m.sz = '' then lower(m.nm)
                 else replace(lower(m.nm), lower(m.sz), ' ') end,
            '[0-9]{2,4}\s*x\s*[0-9]{2,4}', ' ', 'g'),
          '\s+', ' ', 'g'),
        ' ,-–—') as stem
    from merged m
  ),
  families as (
    /**
     * 🔴 THE KEY CARRIES THE PLACE, NOT JUST THE STEM.
     *
     * The first version wrote `variant_group = stem`, and that undid the work
     * of the HAVING clause below: the rule correctly separates „kalinsta" in
     * bedroom/dressers from „kalinsta" in lighting/chandeliers, and then both
     * families were written with the key „kalinsta" — merging a dresser, a
     * desk, a nightstand, a chandelier and a floor lamp into ONE group of 12.
     * Nothing disappeared (the pickers refuse to address twins), but one card
     * offered a colour chip that jumped from a dresser to a chandelier.
     *
     * The key is now the family's own address, which is also what the admin
     * screen shows: „legato · bedroom/nightstands".
     */
    select cat, subs, stem,
           stem || ' · ' || coalesce(
             (select c.slug from public.product_categories c where c.id = cat), '?')
             || coalesce('/' || subs[1], '') as key,
           count(*)::int as n,
           array_agg(id) as ids,
           array_agg(sku order by sku) as skus
      from stemmed
     where length(stem) >= 3
     group by cat, subs, stem
    having count(*) >= 2
       -- 6. untouched by hand
       and bool_and(variant_group is null)
       -- 3. something to pick on every member
       and bool_and(sz <> '' or col <> '')
       -- 4. no two members the pickers cannot tell apart
       and count(distinct (lower(sz), lower(col))) = count(*)
       -- 5. a varying axis must be filled in on every member
       and (count(distinct nullif(lower(sz), '')) < 2 or bool_and(sz <> ''))
       and (count(distinct nullif(lower(col), '')) < 2 or bool_and(col <> ''))
       /**
        * 7. AND AT LEAST ONE AXIS MUST ACTUALLY OFFER A CHOICE.
        *
        * Found by walking the result on the live catalogue: „riga" qualified
        * with two products — one sized 160x200, one with no size at all, both
        * ნაცრისფერი. Condition 5 passed it, because only ONE distinct
        * non-empty size exists and so „the size varies" was false. But a
        * single value is not a picker: the page offered no chips at all and
        * the second product was unreachable, so the listing kept it as its own
        * card and the family did nothing. A family needs two distinct values
        * on at least one axis to be a family.
        */
       and (count(distinct nullif(lower(sz), '')) >= 2
            or count(distinct nullif(lower(col), '')) >= 2)
  )
  insert into _autogroup_pick (id, sku, stem)
  select unnest(f.ids), null, f.key from families f;

  select count(distinct stem)::int, count(*)::int
    into v_families, v_products from _autogroup_pick;

  select jsonb_agg(x) into v_examples from (
    select jsonb_build_object('group', stem, 'products', count(*)) as x
      from _autogroup_pick group by stem order by count(*) desc limit 10
  ) s;

  if not p_dry and v_products > 0 then
    update public.products p
       set variant_group = k.stem
      from _autogroup_pick k
     where p.id = k.id;

    insert into public.audit_log
      (entity_type, entity_id, action, field, old_value, new_value, changed_by, reason)
    select 'product', p.sku, 'VARIANT_GROUP', 'variant_group', null, k.stem, p_by,
           'automatic grouping (0034)'
      from _autogroup_pick k join public.products p on p.id = k.id;
  end if;

  return jsonb_build_object(
    'dry_run', p_dry,
    'families', v_families,
    'products', v_products,
    'examples', coalesce(v_examples, '[]'::jsonb));
end;
$$;

comment on function public.autogroup_variants(text, boolean) is
  'Groups the variant families that can be grouped without hiding a product (owner''s request 2026-11-14). Re-runnable; never overwrites a hand-made group. Call with p_dry = true to count first.';

revoke all on function public.autogroup_variants(text, boolean)
  from public, anon, authenticated;
