-- =====================================================================
-- 0012 — ORDERS
-- Enza Home Georgia · specification §13, §22–§28, §35–§39, §50
--
-- The website could take a callback request and nothing else. This adds the
-- order itself: what the customer bought, at which price, reserved against
-- which warehouse, and every change the sales team makes to it afterwards.
--
-- TWO RULES SHAPE THE WHOLE FILE.
--
-- 1. The client never states a price. `place_order()` reads the published
--    price inside the database and computes the totals itself. A browser can
--    ask for three sofas; it cannot say what a sofa costs.
--
-- 2. An order item is a SNAPSHOT (§36). Name, SKU and price are copied at
--    purchase time, so last month's order still reads as it was sold when
--    the catalogue moves on.
--
-- WHAT THIS DELIBERATELY DOES NOT DO: write to APEX. A website order is not
-- an ERP order until a human creates it there (§23, §59). The APEX number is
-- typed into the admin afterwards, and that is the only link.
-- =====================================================================

create sequence if not exists public.order_number_seq start 10000;

create table public.orders (
  id            uuid primary key default gen_random_uuid(),
  order_number  text not null unique,

  /** null for a guest: §4 wants accounts, but a shop that refuses an order
      from someone who has not registered is a shop with fewer orders */
  customer_id   uuid references public.customers(id) on delete set null,

  status         text not null default 'NEW',
  payment_method text not null default 'CASH',
  payment_status text not null default 'UNPAID',

  -- contact as given at checkout; kept on the order even if the profile changes
  contact_name  text not null,
  phone         text not null,
  email         text,
  /** §22: the sales team must see whether this number was ever verified */
  phone_verified_at timestamptz,

  delivery_address text,
  delivery_city    text,
  note             text,

  subtotal      numeric(12,2) not null default 0,
  discount      numeric(12,2) not null default 0,
  delivery_cost numeric(12,2) not null default 0,
  total         numeric(12,2) not null default 0,
  currency      text not null default 'GEL',

  -- §28: traceability without ever writing into APEX
  apex_order_number  text,
  created_in_apex_at timestamptz,
  created_in_apex_by text,

  cancelled_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint orders_status_known check (status in (
    'NEW', 'PENDING_APEX_CHECK', 'CUSTOMER_CONTACT_REQUIRED', 'AWAITING_CUSTOMER_DECISION',
    'MODIFIED', 'READY_FOR_APEX', 'CREATED_IN_APEX', 'PROCESSING', 'COMPLETED',
    'CANCELLED', 'PARTIALLY_CANCELLED', 'REFUNDED', 'PARTIALLY_REFUNDED')),
  constraint orders_payment_method_known check (payment_method in ('CASH', 'TBC', 'BOG')),
  constraint orders_payment_status_known check (payment_status in
    ('UNPAID', 'PAID', 'PARTIALLY_REFUNDED', 'REFUNDED', 'FAILED')),
  constraint orders_contact_name_given check (length(btrim(contact_name)) between 2 and 120),
  constraint orders_phone_given check (length(btrim(phone)) between 5 and 32),
  constraint orders_currency_gel check (currency = 'GEL'),
  constraint orders_totals_not_negative check (subtotal >= 0 and total >= 0 and delivery_cost >= 0)
);

comment on table public.orders is
  'A website order. It is NOT an APEX order until the sales team creates one there and types the number in (§23, §28).';
comment on column public.orders.phone_verified_at is
  'Copied from the customer''s profile at checkout. Null means the number was never verified — the sales team is shown that plainly.';

create index orders_recent_idx   on public.orders (created_at desc);
create index orders_status_idx   on public.orders (status, created_at desc);
create index orders_customer_idx on public.orders (customer_id);

create trigger orders_touch
  before update on public.orders
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------
-- §36 order items — a snapshot, not a reference
-- ---------------------------------------------------------------------
create table public.order_items (
  id       uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,

  /** kept for linking back, but every figure below is a copy */
  product_id uuid references public.products(id) on delete set null,

  apex_product_code        text,
  sku_at_purchase          text not null,
  product_name_at_purchase text not null,
  colour                   text,

  quantity            integer not null,
  unit_price_at_purchase numeric(12,2) not null,
  discount_at_purchase   numeric(12,2) not null default 0,
  line_total             numeric(12,2) not null,
  status                 text not null default 'ACTIVE',

  created_at timestamptz not null default now(),

  constraint order_item_quantity_positive check (quantity > 0 and quantity <= 99),
  constraint order_item_price_not_negative check (unit_price_at_purchase >= 0),
  constraint order_item_status_known check (status in ('ACTIVE', 'REMOVED', 'RETURNED'))
);

comment on table public.order_items is
  'What was bought, as it was at purchase time (§36). Old orders must not change when the catalogue does.';

create index order_items_order_idx on public.order_items (order_id);

-- now that orders exist, the reservations from 0011 can name them properly
alter table public.inventory_reservations
  add constraint reservations_order_fk
    foreign key (order_id) references public.orders(id) on delete set null,
  add constraint reservations_order_item_fk
    foreign key (order_item_id) references public.order_items(id) on delete set null;

-- ---------------------------------------------------------------------
-- placing an order
--
-- Everything that decides money happens here: the price comes from
-- `v_active_prices`, the delivery charge from the same rule the cart shows,
-- and the totals are summed in SQL. The caller supplies SKUs, quantities and
-- contact details — nothing else is trusted.
-- ---------------------------------------------------------------------
create or replace function public.place_order(
  p_items jsonb,
  p_contact jsonb,
  p_customer uuid,
  p_phone_verified_at timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order_id uuid;
  v_number   text;
  v_subtotal numeric(12,2) := 0;
  v_delivery numeric(12,2) := 0;
  v_count    integer;
  v_free_over constant numeric := 2000;
  v_delivery_fee constant numeric := 60;
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'EMPTY_CART' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_items) > 50 then
    raise exception 'TOO_MANY_ITEMS' using errcode = 'P0001';
  end if;

  create temporary table _lines on commit drop as
  select
    p.id as product_id,
    p.sku,
    p.name_ka,
    p.apex_product_code,
    nullif(btrim(x->>'colour'), '') as colour,
    least(greatest(coalesce((x->>'quantity')::int, 1), 1), 99) as quantity,
    v.price
  from jsonb_array_elements(p_items) x
  join public.products p on p.sku = btrim(x->>'sku')
  join public.v_active_prices v on v.sku = p.sku
  where p.is_visible and p.is_active;

  select count(*) into v_count from _lines;
  -- a line that resolved to nothing means an unpriced, hidden or unknown SKU;
  -- rather than quietly dropping it, the whole order is refused
  if v_count <> jsonb_array_length(p_items) then
    raise exception 'ITEM_NOT_ORDERABLE' using errcode = 'P0001';
  end if;

  select sum(price * quantity) into v_subtotal from _lines;
  v_delivery := case when v_subtotal >= v_free_over then 0 else v_delivery_fee end;

  v_number := 'ENZ-' || nextval('public.order_number_seq')::text;

  insert into public.orders (
    order_number, customer_id, status, payment_method, contact_name, phone, email,
    phone_verified_at, delivery_address, delivery_city, note,
    subtotal, delivery_cost, total)
  values (
    v_number, p_customer, 'NEW',
    coalesce(nullif(p_contact->>'payment_method', ''), 'CASH'),
    btrim(p_contact->>'name'),
    btrim(p_contact->>'phone'),
    nullif(btrim(p_contact->>'email'), ''),
    p_phone_verified_at,
    nullif(btrim(p_contact->>'address'), ''),
    nullif(btrim(p_contact->>'city'), ''),
    nullif(btrim(p_contact->>'note'), ''),
    v_subtotal, v_delivery, v_subtotal + v_delivery)
  returning id into v_order_id;

  insert into public.order_items (
    order_id, product_id, apex_product_code, sku_at_purchase,
    product_name_at_purchase, colour, quantity, unit_price_at_purchase, line_total)
  select v_order_id, product_id, apex_product_code, sku, name_ka, colour,
         quantity, price, price * quantity
    from _lines;

  -- §13: a reservation per item, where there is stock to reserve against.
  -- Products with no inventory row yet (the catalogue is not synced from APEX
  -- at all today) simply get none, and the sales team sees the order as
  -- needing a stock check rather than a reservation that pretends to exist.
  insert into public.inventory_reservations
    (order_id, order_item_id, product_id, warehouse_id, quantity, status)
  select v_order_id, oi.id, oi.product_id, inv.warehouse_id, oi.quantity, 'ACTIVE'
    from public.order_items oi
    join lateral (
      select i.warehouse_id
        from public.inventory i
        join public.warehouses w on w.id = i.warehouse_id
       where i.product_id = oi.product_id and w.is_sellable_online and w.is_active
       order by i.apex_quantity desc
       limit 1
    ) inv on true
   where oi.order_id = v_order_id;

  insert into public.audit_log
    (entity_type, entity_id, action, field, new_value, changed_by, reason)
  values ('order', v_order_id::text, 'CREATE', 'status', 'NEW',
          coalesce(p_contact->>'name', 'customer'), 'website checkout');

  return jsonb_build_object(
    'order_id', v_order_id,
    'order_number', v_number,
    'subtotal', v_subtotal,
    'delivery_cost', v_delivery,
    'total', v_subtotal + v_delivery);
end;
$$;

-- ---------------------------------------------------------------------
-- §25, §27 the sales team moves the order along
-- ---------------------------------------------------------------------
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
  -- the movement.
  if p_status = 'CREATED_IN_APEX' then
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

-- §28 recording the ERP number the sales team created by hand
create or replace function public.set_apex_order_number(
  p_order uuid, p_number text, p_by text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_old text;
begin
  select apex_order_number into v_old from public.orders where id = p_order;

  update public.orders
     set apex_order_number = nullif(btrim(p_number), ''),
         created_in_apex_at = case when nullif(btrim(p_number), '') is null then null else now() end,
         created_in_apex_by = case when nullif(btrim(p_number), '') is null then null else p_by end
   where id = p_order;

  insert into public.audit_log
    (entity_type, entity_id, action, field, old_value, new_value, changed_by, reason)
  values ('order', p_order::text, 'APEX', 'apex_order_number', v_old, btrim(p_number), p_by,
          'ERP order reference recorded');
end;
$$;

-- ---------------------------------------------------------------------
-- RLS
--
-- Orders hold names, phone numbers and addresses. The public key gets no
-- read at all; a signed-in customer may see their own, and the sales team
-- works through the service role behind the admin password.
-- ---------------------------------------------------------------------
alter table public.orders      enable row level security;
alter table public.order_items enable row level security;

create policy orders_own_select on public.orders
  for select to authenticated using (auth.uid() = customer_id);

create policy order_items_own_select on public.order_items
  for select to authenticated using (exists (
    select 1 from public.orders o where o.id = order_items.order_id and o.customer_id = auth.uid()));

revoke all on public.orders      from anon, authenticated;
revoke all on public.order_items from anon, authenticated;
grant select on public.orders      to authenticated;
grant select on public.order_items to authenticated;

-- Checkout runs server-side with the public key, so the placing function is
-- callable by it — but it is the ONLY way in, and it decides every figure.
revoke all on function public.place_order(jsonb, jsonb, uuid, timestamptz) from public;
grant execute on function public.place_order(jsonb, jsonb, uuid, timestamptz) to anon, authenticated;

revoke all on function public.set_order_status(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.set_apex_order_number(uuid, text, text) from public, anon, authenticated;
