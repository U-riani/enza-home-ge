-- =====================================================================
-- 0028 — THE ONE FIELD THE ERP CAN ACTUALLY SUPPLY
-- Enza Home Georgia · owner's item 2, step 3
--
-- Step 0 looked before anything was built, and the answer was narrow:
-- of the four content columns, only `size` carries usable data.
--
--   size            1,280 of 2,372 linked products · 94 distinct
--                   `200x220`, `160x200`, `Single` · no Turkish
--   color           0 of 2,372 — and ONE row in the whole 3,685-product ERP
--   attributes      0 products, 0 entries
--   category_name   100% filled, 100% English (`Duvet Cover Set` ×412)
--   product_name_ge not Georgian: 2,337 Latin + 35 Turkish
--
-- So this function writes `products.size` and nothing else. Two importers
-- that were planned are not written at all, because there is nothing for
-- them to import.
--
-- WHAT IT WILL NOT DO. It never reads or writes `admin_overrides`: a hand
-- correction wins at read time, so the base column is free to hold whatever
-- the ERP says, and the importer does not have to know the override layer
-- exists. It touches no other column, no price, no visibility.
--
-- A dry run writes nothing and journals nothing — a run that did not happen
-- must not appear in the log that §45 asks for.
-- =====================================================================

create or replace function public.apply_erp_sizes(
  p_rows jsonb,
  p_by text default 'erp-content',
  p_dry_run boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_started   timestamptz := clock_timestamp();
  v_received  integer := 0;
  v_filled    integer := 0;
  v_changed   integer := 0;
  v_unchanged integer := 0;
  v_unknown   integer := 0;
  v_log       uuid;
begin
  if jsonb_typeof(p_rows) <> 'array' then
    raise exception 'FEED_NOT_AN_ARRAY' using errcode = 'P0001';
  end if;

  -- qualified: `search_path` searches public first, so an unqualified drop
  -- would miss a temp table left by an earlier call in one transaction
  drop table if exists pg_temp._sizes;
  create temporary table pg_temp._sizes on commit drop as
  select nullif(btrim(x->>'sku'), '')  as sku,
         nullif(btrim(x->>'size'), '') as size
    from jsonb_array_elements(p_rows) x;

  select count(*) into v_received from pg_temp._sizes;
  create index on pg_temp._sizes (sku);

  -- a SKU this catalogue does not have is reported, never created: the ERP
  -- does not decide what the shop sells (§10)
  select count(*) into v_unknown
    from pg_temp._sizes s
   where s.sku is not null
     and not exists (select 1 from public.products p where p.sku = s.sku);

  select count(*) into v_filled
    from pg_temp._sizes s
    join public.products p on p.sku = s.sku
   where s.size is not null and (p.size is null or btrim(p.size) = '');

  select count(*) into v_changed
    from pg_temp._sizes s
    join public.products p on p.sku = s.sku
   where s.size is not null and p.size is not null
     and btrim(p.size) <> '' and btrim(p.size) <> s.size;

  select count(*) into v_unchanged
    from pg_temp._sizes s
    join public.products p on p.sku = s.sku
   where s.size is not null and btrim(coalesce(p.size, '')) = s.size;

  if not p_dry_run then
    update public.products p
       set size = s.size,
           updated_at = now()
      from pg_temp._sizes s
     where p.sku = s.sku
       and s.size is not null
       and btrim(coalesce(p.size, '')) <> s.size;

    insert into public.integration_logs (
      integration_type, status, records_received, records_inserted,
      records_updated, records_failed, started_at, finished_at, error_message)
    values (
      'ERP_CONTENT_SIZES',
      case when v_unknown > 0 then 'PARTIAL' else 'SUCCESS' end,
      v_received, v_filled, v_changed, v_unknown,
      v_started, clock_timestamp(),
      case when v_unknown > 0
           then v_unknown::text || ' sku not in catalogue'
           else null end)
    returning id into v_log;
  end if;

  return jsonb_build_object(
    'dry_run',   p_dry_run,
    'log_id',    v_log,
    'received',  v_received,
    'filled',    v_filled,
    'changed',   v_changed,
    'unchanged', v_unchanged,
    'unknown',   v_unknown,
    'by',        p_by);
end;
$$;

comment on function public.apply_erp_sizes(jsonb, text, boolean) is
  'Writes products.size from the ERP (owner item 2, step 3). Touches nothing else, and never admin_overrides — a hand correction wins at read time.';

revoke all on function public.apply_erp_sizes(jsonb, text, boolean) from public, anon, authenticated;
