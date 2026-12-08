-- =====================================================================
-- 0024 — the zeroing query needs an index to be affordable
-- Enza Home Georgia · specification §17, §18
--
-- 0023 made the nightly sync ask, for every stored row in the warehouses a
-- feed covered, whether that feed mentions it. `pg_temp._feed` carries no
-- index, so Postgres answered by scanning all 10,479 feed rows for each of
-- 10,479 inventory rows — twice, once to count and once to update. Measured
-- on the live data: the job went from ~6 seconds to **45**, with the
-- function's own ceiling at 60.
--
-- One index on the column the question joins by. Everything else is 0023
-- verbatim.
-- =====================================================================

create or replace function public.apply_stock_sync(
  p_rows jsonb, p_by text default 'apex-sync', p_dry_run boolean default true,
  p_full_feed boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_started    timestamptz := clock_timestamp();
  v_received   integer := 0;
  v_inserted   integer := 0;
  v_updated    integer := 0;
  v_failed     integer := 0;
  v_changed    integer := 0;
  v_unchanged  integer := 0;
  v_duplicates integer := 0;
  v_zeroed     integer := 0;
  v_status     text;
  v_log        uuid;
begin
  if jsonb_typeof(p_rows) <> 'array' then
    raise exception 'FEED_NOT_AN_ARRAY' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_rows) = 0 then
    raise exception 'FEED_EMPTY' using errcode = 'P0001';
  end if;

  drop table if exists pg_temp._feed;
  create temporary table pg_temp._feed on commit drop as
  with raw as (
    select t.ordinality                                  as row_number,
           nullif(btrim(t.x->>'product_code'), '')       as product_code,
           nullif(btrim(t.x->>'warehouse_code'), '')     as warehouse_code,
           btrim(coalesce(t.x->>'quantity', ''))         as quantity_text
      from jsonb_array_elements(p_rows) with ordinality as t(x, ordinality)
  ), typed as (
    select row_number, product_code, warehouse_code,
           case when quantity_text ~ '^[0-9]{1,9}$' then quantity_text::integer end as quantity
      from raw
  ), ranked as (
    select typed.*,
           row_number() over (partition by product_code, warehouse_code
                              order by row_number desc) as newest
      from typed
  )
  select r.row_number, r.product_code, r.warehouse_code, r.quantity,
         p.id as product_id, w.id as warehouse_id, i.id as inventory_id,
         i.apex_quantity as previous_quantity,
         case
           when r.product_code   is null then 'NO_PRODUCT_CODE'
           when r.warehouse_code is null then 'NO_WAREHOUSE_CODE'
           when r.quantity       is null then 'BAD_QUANTITY'
           when r.newest > 1             then 'DUPLICATE_ROW'
           when p.id is null             then 'UNKNOWN_PRODUCT'
           when w.id is null             then 'UNKNOWN_WAREHOUSE'
         end as problem
    from ranked r
    left join public.products   p on p.apex_product_code   = r.product_code
    left join public.warehouses w on w.apex_warehouse_code = r.warehouse_code
    left join public.inventory  i on i.product_id = p.id and i.warehouse_id = w.id;

  /**
   * An index on the temp table, which is not a micro-optimisation.
   *
   * The zeroing added in 0023 asks, for every inventory row in the covered
   * warehouses, whether the feed mentions it. Without an index that is a
   * nested loop over 10,479 feed rows for each of 10,479 inventory rows, run
   * twice (once to count, once to update): the nightly job went from ~6
   * seconds to **45**, against a `maxDuration` of 60. One index makes each
   * question a lookup.
   */
  create index on pg_temp._feed (inventory_id);
  analyze pg_temp._feed;

  select count(*),
         count(*) filter (where problem is not null),
         count(*) filter (where problem = 'DUPLICATE_ROW'),
         count(*) filter (where problem is null and inventory_id is null),
         count(*) filter (where problem is null and inventory_id is not null),
         count(*) filter (where problem is null
                            and (inventory_id is null
                                 or quantity is distinct from previous_quantity)),
         count(*) filter (where problem is null and inventory_id is not null
                            and quantity = previous_quantity)
    into v_received, v_failed, v_duplicates, v_inserted, v_updated,
         v_changed, v_unchanged
    from pg_temp._feed;

  /**
   * The rows a complete feed does NOT mention, counted before anything is
   * written so a dry run can report them too.
   *
   * `p_full_feed` is the claim "this is the whole picture", which only the
   * cron makes: it sends the entire ERP every night. A file uploaded by hand
   * may cover a single warehouse, so the admin screen never claims it.
   *
   * Even with the flag, the scope is the WAREHOUSES THE FEED COVERED — a
   * one-warehouse feed can never empty another warehouse's shelves.
   */
  if p_full_feed then
    drop table if exists pg_temp._feed_warehouses;
    create temporary table pg_temp._feed_warehouses on commit drop as
    select distinct warehouse_id
      from pg_temp._feed
     where problem is null and warehouse_id is not null;

    select count(*) into v_zeroed
      from public.inventory i
     where i.warehouse_id in (select warehouse_id from pg_temp._feed_warehouses)
       and i.apex_quantity <> 0
       and not exists (select 1 from pg_temp._feed f
                        where f.problem is null and f.inventory_id = i.id);
  end if;

  if not p_dry_run then
    update public.inventory i
       set apex_quantity = f.quantity,
           last_apex_sync_at = now()
      from pg_temp._feed f
     where f.problem is null and f.inventory_id = i.id;

    insert into public.inventory (product_id, warehouse_id, apex_quantity, last_apex_sync_at)
    select f.product_id, f.warehouse_id, f.quantity, now()
      from pg_temp._feed f
     where f.problem is null and f.inventory_id is null;

    -- what a complete feed does not mention is no longer on the shelf.
    -- `manual_adjustment` and every reservation are untouched (§16, §19):
    -- this writes the same two columns as the rest of the sync.
    if p_full_feed then
      update public.inventory i
         set apex_quantity = 0,
             last_apex_sync_at = now()
       where i.warehouse_id in (select warehouse_id from pg_temp._feed_warehouses)
         and i.apex_quantity <> 0
         and not exists (select 1 from pg_temp._feed f
                          where f.problem is null and f.inventory_id = i.id);
    end if;

    v_status := case
                  when v_failed = 0         then 'SUCCESS'
                  when v_failed = v_received then 'FAILED'
                  else 'PARTIAL'
                end;

    -- §45 — and `clock_timestamp()` here, so the pair measures elapsed time
    insert into public.integration_logs
      (integration_type, started_at, finished_at, status,
       records_received, records_inserted, records_updated, records_failed, error_message)
    values ('STOCK_DAILY_SYNC', v_started, clock_timestamp(), v_status,
            v_received, v_inserted, v_updated, v_failed,
            (select string_agg(distinct problem, ', ' order by problem)
               from pg_temp._feed where problem is not null))
    returning id into v_log;

    insert into public.audit_log
      (entity_type, entity_id, action, field, old_value, new_value, changed_by, reason)
    values ('integration', v_log::text, 'SYNC', 'apex_quantity',
            v_received || ' received', v_changed || ' changed', p_by,
            'STOCK_DAILY_SYNC' ||
            case when p_full_feed then ' · full feed, ' || v_zeroed::text || ' zeroed'
                 else ' · partial feed' end);
  end if;

  return jsonb_build_object(
    'dry_run',    p_dry_run,
    'log_id',     v_log,
    'status',     coalesce(v_status, 'DRY_RUN'),
    'received',   v_received,
    'inserted',   v_inserted,
    'updated',    v_updated,
    'changed',    v_changed,
    'unchanged',  v_unchanged,
    'failed',     v_failed,
    'duplicates', v_duplicates,
    'full_feed',  p_full_feed,
    -- rows the feed did not mention, in the warehouses it covered
    'zeroed',     v_zeroed,
    'problems', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'row', row_number, 'product_code', product_code,
               'warehouse_code', warehouse_code, 'problem', problem)
               order by row_number), '[]'::jsonb)
        from (select * from pg_temp._feed where problem is not null
               order by row_number limit 50) q),
    'sample', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'product_code', product_code, 'warehouse_code', warehouse_code,
               'from', previous_quantity, 'to', quantity,
               'new_row', inventory_id is null)
               order by abs(coalesce(quantity, 0) - coalesce(previous_quantity, 0)) desc,
                        product_code), '[]'::jsonb)
        from (select * from pg_temp._feed
               where problem is null
                 and (inventory_id is null or quantity is distinct from previous_quantity)
               order by abs(coalesce(quantity, 0) - coalesce(previous_quantity, 0)) desc
               limit 50) s));
end;
$$;

comment on function public.apply_stock_sync(jsonb, text, boolean, boolean) is
  'Applies an APEX stock feed (§17, §18). Dry run by default. Writes apex_quantity and last_apex_sync_at only (§16, §19). With p_full_feed, rows the feed does not mention are zeroed, scoped to the warehouses it covered; the temp feed is indexed so that question stays affordable.';
