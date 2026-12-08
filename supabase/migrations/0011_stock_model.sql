-- =====================================================================
-- 0011 — STOCK MODEL
-- Enza Home Georgia · specification §11–§14, §16–§19, §32, §33, §45
--
-- Built BEFORE the APEX integration on purpose. These are all website-side
-- tables: APEX only ever fills `apex_quantity` (§3.1, §17). Having them in
-- place means the integration has somewhere to land on its first run, and
-- the admin screens can be exercised with manual numbers today.
--
-- THE RULE THE WHOLE MODEL EXISTS FOR (§12): stock is not one number.
--
--     available = MAX(apex_quantity
--                     + manual_adjustment
--                     - active reservations
--                     - reservations pending an APEX deduction, 0)
--
-- Which is why `apex_quantity` is written by exactly one thing — the sync —
-- and reservations and manual adjustments live apart from it, where no sync
-- can overwrite them (§16, §19).
-- =====================================================================

-- ---------------------------------------------------------------------
-- §11 warehouses
-- ---------------------------------------------------------------------
create table public.warehouses (
  id                  uuid primary key default gen_random_uuid(),
  apex_warehouse_code text not null unique,
  name                text not null,
  /** only these warehouses' stock counts towards what the website may sell */
  is_sellable_online  boolean not null default false,
  is_active           boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.warehouses is
  'Mirror of the APEX warehouses the website cares about. `is_sellable_online` decides whether its stock is offered online (§11).';

create trigger warehouses_touch
  before update on public.warehouses
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------
-- §12 stock per product per warehouse
-- ---------------------------------------------------------------------
create table public.inventory (
  id           uuid primary key default gen_random_uuid(),
  product_id   uuid not null references public.products(id) on delete cascade,
  warehouse_id uuid not null references public.warehouses(id) on delete cascade,

  /** written ONLY by the APEX sync; never by an order, never by an admin */
  apex_quantity integer not null default 0,
  /** §33: the website's own correction, positive or negative, never merged
      into apex_quantity */
  manual_adjustment integer not null default 0,

  last_apex_sync_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint inventory_one_row_per_product_per_warehouse unique (product_id, warehouse_id),
  constraint inventory_apex_quantity_not_negative check (apex_quantity >= 0)
);

comment on column public.inventory.apex_quantity is
  'Physical quantity as APEX last reported it. The website never writes this except from a sync.';
comment on column public.inventory.manual_adjustment is
  'Website-side correction (§33). Kept separate so a sync can refresh APEX figures without erasing it.';

create index inventory_product_idx   on public.inventory (product_id);
create index inventory_warehouse_idx on public.inventory (warehouse_id);

create trigger inventory_touch
  before update on public.inventory
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------
-- §33 the audit trail of manual corrections
-- ---------------------------------------------------------------------
create table public.inventory_adjustments (
  id           uuid primary key default gen_random_uuid(),
  inventory_id uuid not null references public.inventory(id) on delete cascade,
  previous_value integer not null,
  new_value      integer not null,
  reason       text not null,
  changed_by   text not null,
  created_at   timestamptz not null default now(),

  constraint inventory_adjustment_reason_given check (length(btrim(reason)) >= 3)
);

comment on table public.inventory_adjustments is
  'Every change to a manual adjustment, with who and why (§33). A correction with no reason is not accepted.';

create index inventory_adjustments_inventory_idx
  on public.inventory_adjustments (inventory_id, created_at desc);

-- ---------------------------------------------------------------------
-- §13, §14 reservations
-- ---------------------------------------------------------------------
create table public.inventory_reservations (
  id           uuid primary key default gen_random_uuid(),
  /** the website order this belongs to. No foreign key yet: `orders` arrives
      in its own migration, and a column that lies about a relationship is
      worse than one that waits for it. */
  order_id      uuid,
  order_item_id uuid,

  product_id   uuid not null references public.products(id) on delete cascade,
  warehouse_id uuid not null references public.warehouses(id) on delete cascade,
  quantity     integer not null,
  status       text not null default 'ACTIVE',

  created_at   timestamptz not null default now(),
  released_at  timestamptz,
  release_reason text,

  constraint reservation_quantity_positive check (quantity > 0),
  constraint reservation_status_known check (status in
    ('ACTIVE', 'PENDING_APEX_DEDUCTION', 'RELEASED', 'CANCELLED', 'EXPIRED')),
  -- a released reservation must say when; one that still counts must not
  constraint reservation_released_consistently check (
    (status in ('RELEASED', 'CANCELLED', 'EXPIRED') and released_at is not null)
    or (status in ('ACTIVE', 'PENDING_APEX_DEDUCTION') and released_at is null))
);

comment on table public.inventory_reservations is
  'Website-side holds on stock (§14). ACTIVE and PENDING_APEX_DEDUCTION both reduce availability; a sync never touches them (§16).';

create index reservations_open_idx
  on public.inventory_reservations (product_id, warehouse_id)
  where status in ('ACTIVE', 'PENDING_APEX_DEDUCTION');
create index reservations_order_idx on public.inventory_reservations (order_id);

-- ---------------------------------------------------------------------
-- §45 integration logs
-- ---------------------------------------------------------------------
create table public.integration_logs (
  id               uuid primary key default gen_random_uuid(),
  integration_type text not null,
  started_at       timestamptz not null default now(),
  finished_at      timestamptz,
  status           text not null default 'RUNNING',
  records_received integer not null default 0,
  records_inserted integer not null default 0,
  records_updated  integer not null default 0,
  records_failed   integer not null default 0,
  error_message    text,

  constraint integration_log_status_known check (status in ('RUNNING','SUCCESS','PARTIAL','FAILED'))
);

comment on table public.integration_logs is
  'One row per integration run (§45). The APEX sync writes here from its first execution.';

create index integration_logs_recent_idx on public.integration_logs (started_at desc);

-- ---------------------------------------------------------------------
-- §12 the formula, in one place
--
-- Availability is DERIVED, never stored: a stored copy is a second truth that
-- drifts the first time a reservation is released by something that forgot to
-- update it. `reserved_quantity` likewise comes from counting reservation
-- rows, exactly as §14 asks.
-- ---------------------------------------------------------------------
create or replace view public.v_website_stock
  with (security_invoker = true) as
select
  i.id                as inventory_id,
  i.product_id,
  p.sku,
  p.name_ka,
  p.apex_product_code,
  i.warehouse_id,
  w.apex_warehouse_code,
  w.name              as warehouse_name,
  w.is_sellable_online,
  i.apex_quantity,
  i.manual_adjustment,
  coalesce(r.active_qty, 0)  as reserved_active,
  coalesce(r.pending_qty, 0) as reserved_pending_apex,
  greatest(
    i.apex_quantity + i.manual_adjustment
      - coalesce(r.active_qty, 0) - coalesce(r.pending_qty, 0),
    0
  )::integer          as available_quantity,
  i.last_apex_sync_at
from public.inventory i
join public.products p   on p.id = i.product_id
join public.warehouses w on w.id = i.warehouse_id
left join lateral (
  select
    sum(quantity) filter (where status = 'ACTIVE')                 as active_qty,
    sum(quantity) filter (where status = 'PENDING_APEX_DEDUCTION') as pending_qty
  from public.inventory_reservations res
  where res.product_id = i.product_id and res.warehouse_id = i.warehouse_id
) r on true;

comment on view public.v_website_stock is
  'The §12 formula. Availability is computed here and nowhere else, so there is one answer to "how many can we sell".';

/** What the storefront will ask: one number per product, sellable warehouses only. */
create or replace view public.v_product_availability
  with (security_invoker = true) as
select
  s.product_id,
  s.sku,
  sum(s.available_quantity)::integer as available_quantity,
  max(s.last_apex_sync_at)           as last_apex_sync_at
from public.v_website_stock s
where s.is_sellable_online
group by s.product_id, s.sku;

-- ---------------------------------------------------------------------
-- RLS — none of this is public. Stock reaches a visitor only through the
-- storefront's own server, never by reading these tables with the anon key.
-- ---------------------------------------------------------------------
alter table public.warehouses             enable row level security;
alter table public.inventory              enable row level security;
alter table public.inventory_adjustments  enable row level security;
alter table public.inventory_reservations enable row level security;
alter table public.integration_logs       enable row level security;

-- ---------------------------------------------------------------------
-- §33 setting a manual adjustment
-- ---------------------------------------------------------------------
create or replace function public.set_manual_adjustment(
  p_inventory uuid, p_value integer, p_reason text, p_by text)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_previous integer;
begin
  if length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'REASON_REQUIRED' using errcode = 'P0001';
  end if;

  select manual_adjustment into v_previous from public.inventory where id = p_inventory;
  if v_previous is null then
    raise exception 'INVENTORY_NOT_FOUND' using errcode = 'P0001';
  end if;

  update public.inventory
     set manual_adjustment = p_value, updated_at = now()
   where id = p_inventory;

  insert into public.inventory_adjustments
    (inventory_id, previous_value, new_value, reason, changed_by)
  values (p_inventory, v_previous, p_value, btrim(p_reason), p_by);

  insert into public.audit_log
    (entity_type, entity_id, action, field, old_value, new_value, changed_by, reason)
  values ('inventory', p_inventory::text, 'ADJUST', 'manual_adjustment',
          v_previous::text, p_value::text, p_by, btrim(p_reason));

  return p_value;
end;
$$;

-- ---------------------------------------------------------------------
-- §17, §18, §19 the daily sync's landing point
--
-- The integration service will send rows of {product_code, warehouse_code,
-- quantity}. This writes `apex_quantity` and `last_apex_sync_at` AND NOTHING
-- ELSE — no reservation, no manual adjustment, no price, no visibility is
-- touched, because §19 says so and because a sync that can edit those is a
-- sync that will one day silently unpublish the catalogue.
--
-- Rows whose product or warehouse is unknown are counted as failures and
-- reported, never created: a product appears on the website because someone
-- imported it, not because a stock feed mentioned it.
-- ---------------------------------------------------------------------
create or replace function public.apply_apex_stock(p_rows jsonb, p_log uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_received integer;
  v_updated  integer := 0;
  v_inserted integer := 0;
  v_failed   integer;
begin
  create temporary table _incoming on commit drop as
  select
    btrim(r->>'product_code')  as product_code,
    btrim(r->>'warehouse_code') as warehouse_code,
    greatest(coalesce((r->>'quantity')::numeric, 0)::integer, 0) as quantity
  from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) r;

  select count(*) into v_received from _incoming;

  with resolved as (
    select p.id as product_id, w.id as warehouse_id, i.quantity
      from _incoming i
      join public.products   p on p.apex_product_code   = i.product_code
      join public.warehouses w on w.apex_warehouse_code = i.warehouse_code
  ),
  upserted as (
    insert into public.inventory (product_id, warehouse_id, apex_quantity, last_apex_sync_at)
    select product_id, warehouse_id, quantity, now() from resolved
    on conflict (product_id, warehouse_id) do update
      set apex_quantity = excluded.apex_quantity,
          last_apex_sync_at = now(),
          updated_at = now()
    returning (xmax = 0) as inserted
  )
  select
    count(*) filter (where inserted),
    count(*) filter (where not inserted)
    into v_inserted, v_updated
  from upserted;

  v_failed := v_received - v_inserted - v_updated;

  if p_log is not null then
    update public.integration_logs
       set finished_at = now(),
           status = case when v_failed = 0 then 'SUCCESS' else 'PARTIAL' end,
           records_received = v_received,
           records_inserted = v_inserted,
           records_updated  = v_updated,
           records_failed   = v_failed
     where id = p_log;
  end if;

  return jsonb_build_object(
    'received', v_received, 'inserted', v_inserted,
    'updated', v_updated, 'failed', v_failed);
end;
$$;

revoke all on function public.set_manual_adjustment(uuid, integer, text, text) from public, anon, authenticated;
revoke all on function public.apply_apex_stock(jsonb, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- §32 the header figures of the Live Stock screen
-- ---------------------------------------------------------------------
create or replace view public.v_stock_summary
  with (security_invoker = true) as
select
  (select count(*) from public.inventory)::int                       as inventory_rows,
  (select count(*) from public.warehouses where is_sellable_online)::int as sellable_warehouses,
  (select max(last_apex_sync_at) from public.inventory)              as last_sync,
  (select count(*) from public.inventory_reservations
     where status in ('ACTIVE','PENDING_APEX_DEDUCTION'))::int       as open_reservations,
  (select count(*) from public.inventory where manual_adjustment <> 0)::int as adjusted_rows;

comment on view public.v_stock_summary is
  'Header figures for the Live Stock admin screen: coverage, last sync, open reservations.';
