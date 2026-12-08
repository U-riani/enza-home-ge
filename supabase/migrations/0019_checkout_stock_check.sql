-- =====================================================================
-- 0019 — THE STOCK CHECK AT CHECKOUT
-- Enza Home Georgia · specification §13, §20, §21, §50
--
-- `place_order` reserved stock without ever asking whether the stock was
-- there. Today that is harmless — `inventory` is empty, so no order gets a
-- reservation at all and every one goes to a manual check. The first APEX
-- sync is what makes it dangerous: the site would start accepting orders for
-- more units than it has and reporting availability clamped at zero, with
-- nothing anywhere saying a line was oversold.
--
-- §20 asks for a live APEX check at checkout. That half needs the integration
-- service. This is the half that does not: the website must at minimum refuse
-- to sell more than its OWN figures allow, and tell the customer which product
-- is short and by how much.
--
-- THE RULE THAT KEEPS THIS HONEST: a product with no stock row is UNKNOWN,
-- not zero. The catalogue is not synced from APEX yet, so treating "no data"
-- as "none available" would refuse every order on the site. Unknown stock
-- stays orderable and reaches the sales team as a line with no reservation,
-- exactly as it does today.
--
-- §21 is still true afterwards: stock can change between this check and the
-- ERP order, and that is an accepted business scenario, not a bug to engineer
-- away. What this prevents is the website contradicting itself.
-- =====================================================================

-- ---------------------------------------------------------------------
-- one number per product, with "do we know anything at all" alongside it
--
-- Recreated from 0011 with two additions: `stock_rows`, so a caller can tell
-- an empty shelf from an unknown one, and the `is_active` filter — a
-- warehouse switched off in the mirror should not be contributing units.
-- `stock_rows` goes last because `create or replace view` may only append.
-- ---------------------------------------------------------------------
create or replace view public.v_product_availability
  with (security_invoker = true) as
select
  s.product_id,
  s.sku,
  sum(s.available_quantity)::integer as available_quantity,
  max(s.last_apex_sync_at)           as last_apex_sync_at,
  count(*)::integer                  as stock_rows
from public.v_website_stock s
join public.warehouses w on w.id = s.warehouse_id and w.is_active
where s.is_sellable_online
group by s.product_id, s.sku;

comment on view public.v_product_availability is
  'Availability per product across sellable, active warehouses (§12). A product absent from this view has no stock data at all, which is not the same as having none.';

-- ---------------------------------------------------------------------
-- §20 what the basket may ask before it is submitted
--
-- SECURITY DEFINER and granted to visitors, because the stock tables
-- themselves must never be readable with the anon key (§3.2). It answers
-- about the SKUs it was handed and nothing else: no warehouse, no reservation
-- detail, no figure for a product that was not asked about.
-- ---------------------------------------------------------------------
create or replace function public.check_cart_availability(p_items jsonb)
returns jsonb
language sql
security definer
set search_path = public, pg_temp
stable
as $$
  with asked as (
    select btrim(x->>'sku') as sku,
           sum(least(greatest(coalesce((x->>'quantity')::int, 1), 1), 99))::int as requested
      from jsonb_array_elements(p_items) x
     where btrim(coalesce(x->>'sku', '')) <> ''
     group by btrim(x->>'sku')
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'sku', a.sku,
           'requested', a.requested,
           'available', v.available_quantity,
           'has_stock_data', v.sku is not null,
           -- unknown stock is orderable; known stock is not, beyond what there is
           'ok', v.sku is null or a.requested <= v.available_quantity)
           order by a.sku), '[]'::jsonb)
    from asked a
    left join public.v_product_availability v on v.sku = a.sku;
$$;

comment on function public.check_cart_availability(jsonb) is
  'Per-SKU availability for a basket (§20). Quantities of the same SKU are summed, because two lines of one product draw on the same shelf.';

grant execute on function public.check_cart_availability(jsonb) to anon, authenticated;

-- ---------------------------------------------------------------------
-- §13, §20, §50 placing the order
--
-- This is 0013's function — the live one, which reads the delivery rule from
-- `website_settings` rather than 0012's constants — with three changes:
--
--   1. it refuses a line that exceeds what the website says is available,
--      naming the SKU and the figures (§20);
--   2. concurrent checkouts of the same product are serialised with an
--      advisory lock, so two customers cannot both pass the check for the
--      last unit in the same instant;
--   3. reservations are allocated across warehouses instead of being pinned
--      to the single largest one — three units can be two here and one there,
--      and a second line of the same product sees what the first already took.
--
-- Everything else is copied verbatim. A rewrite from memory is how the
-- delivery rule would have quietly gone back to being a constant.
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
  v_free_over numeric;
  v_fee       numeric;
  v_short     record;
  v_line      record;
  v_stock     record;
  v_take      integer;
  v_remaining integer;
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'EMPTY_CART' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_items) > 50 then
    raise exception 'TOO_MANY_ITEMS' using errcode = 'P0001';
  end if;

  -- the same row the storefront quotes, so the figure a customer agreed to is
  -- the figure they are charged
  select coalesce((select (value #>> '{}')::numeric from public.website_settings
                    where key = 'delivery.free_over'), 2000),
         coalesce((select (value #>> '{}')::numeric from public.website_settings
                    where key = 'delivery.fee'), 60)
    into v_free_over, v_fee;

  -- qualified: `search_path` searches public first, so an unqualified drop
  -- would miss a temp table left by an earlier call in the same transaction
  drop table if exists pg_temp._lines;
  create temporary table pg_temp._lines on commit drop as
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

  select count(*) into v_count from pg_temp._lines;
  if v_count <> jsonb_array_length(p_items) then
    raise exception 'ITEM_NOT_ORDERABLE' using errcode = 'P0001';
  end if;

  -- §20: hold the door on these products while we check and reserve. Taken in
  -- a fixed order, so two checkouts holding different products can never wait
  -- on each other. The lock lasts to the end of the transaction.
  for v_line in select distinct product_id from pg_temp._lines order by product_id loop
    perform pg_advisory_xact_lock(hashtext('stock:' || v_line.product_id::text));
  end loop;

  -- §20: the same SKU twice in one basket draws on one shelf, so the check is
  -- on the summed quantity, not per line. A product absent from
  -- `v_product_availability` has no stock data and stays orderable.
  select q.sku, q.want, q.available into v_short
    from (
      select l.sku, sum(l.quantity)::int as want,
             a.available_quantity as available, a.stock_rows
        from pg_temp._lines l
        join public.v_product_availability a on a.sku = l.sku
       group by l.sku, a.available_quantity, a.stock_rows
    ) q
   where q.stock_rows > 0 and q.want > q.available
   order by q.sku
   limit 1;
  if v_short.sku is not null then
    raise exception 'INSUFFICIENT_STOCK: % want % available %',
      v_short.sku, v_short.want, v_short.available using errcode = 'P0001';
  end if;

  select sum(price * quantity) into v_subtotal from pg_temp._lines;
  v_delivery := case when v_subtotal >= v_free_over then 0 else v_fee end;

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
    from pg_temp._lines;

  -- §13: a reservation per item, split across warehouses when one cannot
  -- cover the line. A product with no inventory row still gets none — the
  -- sales team sees it as needing a stock check rather than as a hold that
  -- pretends to exist.
  --
  -- The inner query is re-read per item on purpose: two lines of the same
  -- product must not both be handed the same units.
  --
  -- Largest line first, and largest warehouse first within a line. Not
  -- cosmetic: processing a 1-unit line before a 2-unit line let the small one
  -- take from the only warehouse that could have filled the big one in a
  -- single hold, and the big line then came out split across two. The result
  -- was correct either way — every hold within its warehouse, the total
  -- right — but it depended on uuid order, which is to say it was not
  -- reproducible. This makes it so, and fragments fewer holds.
  for v_line in
    select oi.id, oi.product_id, oi.quantity
      from public.order_items oi
     where oi.order_id = v_order_id
     order by oi.quantity desc, oi.id
  loop
    v_remaining := v_line.quantity;
    for v_stock in
      select ws.warehouse_id, ws.available_quantity
        from public.v_website_stock ws
        join public.warehouses w on w.id = ws.warehouse_id and w.is_active
       where ws.product_id = v_line.product_id
         and ws.is_sellable_online
         and ws.available_quantity > 0
       order by ws.available_quantity desc, ws.warehouse_id
    loop
      exit when v_remaining <= 0;
      v_take := least(v_remaining, v_stock.available_quantity);
      insert into public.inventory_reservations
        (order_id, order_item_id, product_id, warehouse_id, quantity, status)
      values (v_order_id, v_line.id, v_line.product_id, v_stock.warehouse_id,
              v_take, 'ACTIVE');
      v_remaining := v_remaining - v_take;
    end loop;
  end loop;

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

comment on function public.place_order(jsonb, jsonb, uuid, timestamptz) is
  'Turns a basket into an order (§50). Prices come from the published list, never the request; stock is checked and reserved under an advisory lock (§13, §20). Unknown stock stays orderable.';

revoke all on function public.place_order(jsonb, jsonb, uuid, timestamptz) from public;
grant execute on function public.place_order(jsonb, jsonb, uuid, timestamptz) to anon, authenticated;
