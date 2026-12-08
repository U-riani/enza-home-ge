-- =====================================================================
-- ROLLBACK for 0019 — restores 0013's `place_order` verbatim.
--
-- `place_order` is the live checkout. If 0019's verification fails, this
-- puts the previous definition back in one statement, and the site keeps
-- taking orders (without the §20 stock check) while the fault is found.
--
-- Extracted from 0013_promotions_and_settings.sql, not retyped.
--
--     SUPABASE_ACCESS_TOKEN=... python3 - <<'PY'
--     ... send this file to /v1/projects/{ref}/database/query
--     PY
-- =====================================================================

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
  if v_count <> jsonb_array_length(p_items) then
    raise exception 'ITEM_NOT_ORDERABLE' using errcode = 'P0001';
  end if;

  select sum(price * quantity) into v_subtotal from _lines;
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
    from _lines;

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

revoke all on function public.place_order(jsonb, jsonb, uuid, timestamptz) from public;
grant execute on function public.place_order(jsonb, jsonb, uuid, timestamptz) to anon, authenticated;
