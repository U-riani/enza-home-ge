-- =====================================================================
-- 0018 — DAILY STOCK SYNCHRONISATION (website half)
-- Enza Home Georgia · specification §15.3, §16, §17, §18, §19, §32, §45
--
-- APEX is not reachable yet, and that does not block this: the website half
-- of the sync is the half with all the rules in it. The transport is the only
-- thing APEX decides — a file today, a service call later — and it ends in
-- the same function either way.
--
-- THE FEED, as §17 specifies it: ProductCode, WarehouseCode, Quantity,
-- UpdatedAt. Rows arrive as jsonb:
--
--     [{"product_code":"10000543","warehouse_code":"C01","quantity":5}, …]
--
-- WHAT IT CHANGES (§18): `apex_quantity` and `last_apex_sync_at`. Nothing
-- else. Not reservations, not pending-deduction reservations, not orders, not
-- customers, not descriptions, not images, not prices, not visibility, and
-- not the manual adjustment (§19) — the whole list is absent from this
-- function on purpose, and the check script proves it stays absent.
--
-- `UpdatedAt` is deliberately NOT written anywhere. There is no column for
-- it, and spending `last_apex_sync_at` on it would make §32's "last sync"
-- lie: an admin reading that field wants to know when the website last heard
-- from APEX, not when APEX last touched one product. A separate
-- `apex_updated_at` can be added the day someone needs it.
--
-- DRY RUN IS THE DEFAULT. A sync that rewrites 4,000 quantities is not
-- something to discover afterwards, so the function computes the whole result
-- — including what each row would change — and writes nothing unless it is
-- told to. A dry run also writes no `integration_logs` row: a run that did
-- not happen must not appear in the log that §45 asks for.
-- =====================================================================

-- ---------------------------------------------------------------------
-- §15.3 needs evidence, so the evidence has to be captured when the
-- reservation becomes pending — not reconstructed later.
-- ---------------------------------------------------------------------
alter table public.inventory_reservations
  add column if not exists apex_quantity_at_pending integer;

comment on column public.inventory_reservations.apex_quantity_at_pending is
  'APEX quantity at the moment this hold became PENDING_APEX_DEDUCTION (§15.3). Without it a later drop in APEX cannot be attributed to this order, so the hold is never released automatically.';

-- `set_order_status` unchanged except for that snapshot (0012 is the original)
create or replace function public.set_order_status(
  p_order uuid, p_status text, p_by text, p_reason text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_old text;
begin
  select status into v_old from public.orders where id = p_order;
  if v_old is null then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_old = p_status then
    return;
  end if;

  update public.orders set status = p_status where id = p_order;

  -- §15.2: confirming an order does NOT free the stock. The hold becomes a
  -- pending-deduction hold and keeps reducing availability until APEX shows
  -- the movement. §15.3: what APEX showed at this moment is recorded with
  -- it, because that is the number a later drop has to be measured against.
  if p_status = 'CREATED_IN_APEX' then
    update public.inventory_reservations r
       set status = 'PENDING_APEX_DEDUCTION',
           apex_quantity_at_pending = i.apex_quantity
      from public.inventory i
     where r.order_id = p_order and r.status = 'ACTIVE'
       and i.product_id = r.product_id and i.warehouse_id = r.warehouse_id;

    -- a hold with no inventory row has nothing to measure against; it still
    -- becomes pending, and stays unreleasable until a sync creates the row
    update public.inventory_reservations
       set status = 'PENDING_APEX_DEDUCTION'
     where order_id = p_order and status = 'ACTIVE';
  end if;

  if p_status = 'CANCELLED' then
    update public.inventory_reservations
       set status = 'CANCELLED', released_at = now(),
           release_reason = coalesce(nullif(btrim(p_reason), ''), 'order cancelled')
     where order_id = p_order and status in ('ACTIVE', 'PENDING_APEX_DEDUCTION');
    update public.orders
       set cancelled_reason = nullif(btrim(p_reason), '')
     where id = p_order;
  end if;

  insert into public.audit_log
    (entity_type, entity_id, action, field, old_value, new_value, changed_by, reason)
  values ('order', p_order::text, 'STATUS', 'status', v_old, p_status, p_by,
          nullif(btrim(p_reason), ''));
end;
$$;

-- ---------------------------------------------------------------------
-- §17, §18 the sync itself
-- ---------------------------------------------------------------------
create or replace function public.apply_stock_sync(
  p_rows jsonb, p_by text default 'apex-sync', p_dry_run boolean default true)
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
  v_status     text;
  v_log        uuid;
begin
  if jsonb_typeof(p_rows) <> 'array' then
    raise exception 'FEED_NOT_AN_ARRAY' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_rows) = 0 then
    raise exception 'FEED_EMPTY' using errcode = 'P0001';
  end if;

  -- `search_path` puts public before pg_temp, so an unqualified name would
  -- look in public first and the drop would quietly miss the temp table —
  -- which then collides on a second call inside one transaction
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
    -- the same product and warehouse twice in one feed is ambiguous: the last
    -- row wins and the earlier ones are reported rather than silently lost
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

  if not p_dry_run then
    -- §18 — and these two columns are the only ones this function writes
    update public.inventory i
       set apex_quantity = f.quantity,
           last_apex_sync_at = now()
      from pg_temp._feed f
     where f.problem is null and f.inventory_id = i.id;

    -- APEX reporting a product/warehouse pair the website has no row for is
    -- not an error: it is the row's first sync. `manual_adjustment` starts at
    -- 0, which is what §19 means by not touching it.
    insert into public.inventory (product_id, warehouse_id, apex_quantity, last_apex_sync_at)
    select f.product_id, f.warehouse_id, f.quantity, now()
      from pg_temp._feed f
     where f.problem is null and f.inventory_id is null;

    v_status := case
                  when v_failed = 0         then 'SUCCESS'
                  when v_failed = v_received then 'FAILED'
                  else 'PARTIAL'
                end;

    -- §45
    insert into public.integration_logs
      (integration_type, started_at, finished_at, status,
       records_received, records_inserted, records_updated, records_failed, error_message)
    values ('STOCK_DAILY_SYNC', v_started, now(), v_status,
            v_received, v_inserted, v_updated, v_failed,
            (select string_agg(distinct problem, ', ' order by problem)
               from pg_temp._feed where problem is not null))
    returning id into v_log;

    insert into public.audit_log
      (entity_type, entity_id, action, field, old_value, new_value, changed_by, reason)
    values ('integration', v_log::text, 'SYNC', 'apex_quantity',
            v_received || ' received', v_changed || ' changed', p_by,
            'STOCK_DAILY_SYNC');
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

comment on function public.apply_stock_sync(jsonb, text, boolean) is
  'Applies an APEX stock feed (§17, §18). Dry run by default. Writes apex_quantity and last_apex_sync_at only — never reservations, orders, prices or visibility (§16, §19).';

-- ---------------------------------------------------------------------
-- §15.3 releasing a pending hold — never as part of the sync
--
-- §16 is absolute: synchronisation must never delete or overwrite website
-- reservations. §15.3 still wants the hold released once APEX shows the
-- movement. Both hold at once only if the release is a separate, evidenced
-- step, which is what this view and function are.
--
-- Evidence for one hold, both parts required:
--   · the ERP order exists — the order has reached CREATED_IN_APEX or later,
--     so a drop in APEX can be attributed to it at all (§23);
--   · APEX has dropped by at least the held quantity since the moment the
--     hold became pending.
--
-- Without the first part, a unit sold in a physical store (§21) would look
-- exactly like our own deduction and the hold would be released too early.
-- Every pending hold is listed either way, with the reason it is not
-- releasable: a candidate screen that hides what it rejected teaches nobody.
-- ---------------------------------------------------------------------
create or replace view public.v_reservation_release_candidates
  with (security_invoker = true) as
select
  r.id                       as reservation_id,
  r.order_id,
  o.order_number,
  o.status                   as order_status,
  o.apex_order_number,
  p.sku,
  p.name_ka,
  w.name                     as warehouse_name,
  r.quantity,
  r.created_at,
  r.apex_quantity_at_pending,
  i.apex_quantity            as apex_quantity_now,
  (r.apex_quantity_at_pending - i.apex_quantity) as apex_drop,
  i.last_apex_sync_at,
  (o.status in ('CREATED_IN_APEX', 'PROCESSING', 'COMPLETED')
     and r.apex_quantity_at_pending is not null
     and i.apex_quantity is not null
     and i.apex_quantity <= r.apex_quantity_at_pending - r.quantity) as is_releasable,
  case
    when o.status not in ('CREATED_IN_APEX', 'PROCESSING', 'COMPLETED')
      then 'ORDER_NOT_IN_APEX'
    when r.apex_quantity_at_pending is null then 'NO_BASELINE'
    when i.apex_quantity is null            then 'NO_INVENTORY_ROW'
    when i.apex_quantity > r.apex_quantity_at_pending - r.quantity
      then 'APEX_HAS_NOT_DROPPED'
  end as blocked_by
from public.inventory_reservations r
join public.orders     o on o.id = r.order_id
join public.products   p on p.id = r.product_id
join public.warehouses w on w.id = r.warehouse_id
left join public.inventory i
       on i.product_id = r.product_id and i.warehouse_id = r.warehouse_id
where r.status = 'PENDING_APEX_DEDUCTION';

comment on view public.v_reservation_release_candidates is
  'Every pending-deduction hold with the evidence for releasing it (§15.3), and the reason when there is none.';

revoke all on public.v_reservation_release_candidates from anon, authenticated, public;
grant select on public.v_reservation_release_candidates to service_role;

create or replace function public.release_deducted_reservations(
  p_ids uuid[], p_by text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_wanted integer;
  v_found  integer;
  v_blocked text;
begin
  if p_ids is null or coalesce(array_length(p_ids, 1), 0) = 0 then
    raise exception 'NO_RESERVATIONS' using errcode = 'P0001';
  end if;

  select count(*) into v_wanted from (select distinct unnest(p_ids)) q;
  select count(*) into v_found
    from public.v_reservation_release_candidates
   where reservation_id = any(p_ids);
  if v_found <> v_wanted then
    raise exception 'RESERVATION_NOT_PENDING' using errcode = 'P0001';
  end if;

  select string_agg(distinct blocked_by, ', ') into v_blocked
    from public.v_reservation_release_candidates
   where reservation_id = any(p_ids) and not is_releasable;
  if v_blocked is not null then
    raise exception 'NOT_RELEASABLE: %', v_blocked using errcode = 'P0001';
  end if;

  -- the order's own history is where this belongs: it is the last step of
  -- §23's flow, and the sales team reads it on the order (§38)
  insert into public.audit_log
    (entity_type, entity_id, action, field, old_value, new_value, changed_by, reason)
  select 'order', r.order_id::text, 'RESERVATION', 'reservation',
         'PENDING_APEX_DEDUCTION', 'RELEASED', p_by,
         'APEX stock reflected the deduction (§15.3)'
    from public.inventory_reservations r
   where r.id = any(p_ids);

  update public.inventory_reservations
     set status = 'RELEASED',
         released_at = now(),
         release_reason = 'APEX stock reflected the deduction (§15.3)'
   where id = any(p_ids);

  return jsonb_build_object('released', v_wanted);
end;
$$;

comment on function public.release_deducted_reservations(uuid[], text) is
  'Releases pending-deduction holds once APEX has shown the movement (§15.3). Refuses anything the evidence does not cover; never called from the sync (§16).';
