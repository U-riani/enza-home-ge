-- =====================================================================
-- 0016 — ORDER EDITING
-- Enza Home Georgia · specification §24, §25, §52
--
-- When the sales team finds a product unavailable in APEX, §24 lists what
-- the customer may choose: remove the item, reduce the quantity, replace it,
-- keep the rest, or cancel. Until now the panel could only change a status
-- or cancel the whole order — so "the customer will take the other two" had
-- no way of being recorded.
--
-- AN EDIT TOUCHES FOUR THINGS AT ONCE and all four must move together:
--
--   1. the lines        — removed, reduced, or a replacement added
--   2. the totals       — recomputed from the lines, with the SAME delivery
--                         setting the storefront quotes (migration 0013)
--   3. the reservations — a line that shrank must stop holding stock it no
--                         longer needs (§52 step 6)
--   4. the history      — who changed what and WHY (§25)
--
-- Doing them in one function is the point: three of the four done by an
-- application, and the fourth forgotten, is how an order ends up holding
-- stock for an item nobody is buying.
--
-- A removed line is marked REMOVED, never deleted. The order has to keep
-- saying what it once contained — that is the whole argument of §36.
-- =====================================================================

-- a line that is no longer part of the order cannot be returned either
-- (the status filter on `returns` below is corrected in 0017 — a LEFT JOIN
--  condition cannot drop a row, so a REJECTED return still counted here)
create or replace view public.v_order_item_returns
  with (security_invoker = true) as
select
  oi.id as order_item_id,
  oi.order_id,
  oi.sku_at_purchase,
  oi.product_name_at_purchase,
  oi.quantity                                   as ordered_quantity,
  coalesce(sum(ri.quantity), 0)::int            as returned_quantity,
  (oi.quantity - coalesce(sum(ri.quantity), 0))::int as returnable_quantity,
  oi.unit_price_at_purchase
from public.order_items oi
left join public.return_items ri on ri.order_item_id = oi.id
left join public.returns rt on rt.id = ri.return_id and rt.status in ('ACCEPTED', 'COMPLETED')
where oi.status = 'ACTIVE'
group by oi.id;

-- ---------------------------------------------------------------------
-- recalculating one order from its remaining lines
-- ---------------------------------------------------------------------
create or replace function public.recalculate_order(p_order uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_subtotal numeric(12,2);
  v_free_over numeric;
  v_fee numeric;
  v_delivery numeric(12,2);
begin
  select coalesce(sum(line_total), 0) into v_subtotal
    from public.order_items where order_id = p_order and status = 'ACTIVE';

  -- the same row the cart and the checkout quote; an order edited into a
  -- different delivery band must follow the published rule, not a copy of it
  select coalesce((select (value #>> '{}')::numeric from public.website_settings
                    where key = 'delivery.free_over'), 2000),
         coalesce((select (value #>> '{}')::numeric from public.website_settings
                    where key = 'delivery.fee'), 60)
    into v_free_over, v_fee;

  -- an order with nothing left in it owes no delivery charge
  v_delivery := case
    when v_subtotal = 0 then 0
    when v_subtotal >= v_free_over then 0
    else v_fee end;

  update public.orders
     set subtotal = v_subtotal,
         delivery_cost = v_delivery,
         total = v_subtotal + v_delivery
   where id = p_order;
end;
$$;

-- ---------------------------------------------------------------------
-- §25 editing the lines
--
-- `p_changes` is a list of:
--     { "order_item_id": "...", "quantity": 2 }   change a line (0 = remove)
--     { "sku": "1504023", "quantity": 1 }          add a line
--
-- An added line is priced from `v_active_prices` here, inside the database.
-- A replacement item offered at a price typed into a form is exactly the
-- unconfirmed figure this project has spent its life keeping away from
-- customers.
-- ---------------------------------------------------------------------
create or replace function public.edit_order_items(
  p_order uuid, p_changes jsonb, p_reason text, p_by text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_status text;
  v_changed integer := 0;
  v_added   integer := 0;
  v_removed integer := 0;
  v_before  numeric;
  v_after   numeric;
begin
  if length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'REASON_REQUIRED' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_changes) <> 'array' or jsonb_array_length(p_changes) = 0 then
    raise exception 'NO_CHANGES' using errcode = 'P0001';
  end if;

  select status, total into v_status, v_before from public.orders where id = p_order;
  if v_status is null then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;

  -- §25 is explicit that editing happens BEFORE the ERP order exists. Once
  -- APEX holds it, the ERP is the record and a website edit would put the two
  -- systems quietly out of step.
  if v_status in ('CREATED_IN_APEX', 'PROCESSING', 'COMPLETED', 'CANCELLED',
                  'REFUNDED', 'PARTIALLY_REFUNDED') then
    raise exception 'ORDER_LOCKED' using errcode = 'P0001';
  end if;

  -- ---- existing lines -------------------------------------------------
  create temporary table _edits on commit drop as
  select
    (x->>'order_item_id')::uuid as order_item_id,
    greatest(coalesce((x->>'quantity')::int, 0), 0) as quantity
  from jsonb_array_elements(p_changes) x
  where nullif(x->>'order_item_id', '') is not null;

  if exists (
    select 1 from _edits e
    left join public.order_items oi on oi.id = e.order_item_id and oi.order_id = p_order
    where oi.id is null)
  then
    raise exception 'ITEM_NOT_IN_ORDER' using errcode = 'P0001';
  end if;

  -- a line cannot shrink below what has already come back from the customer
  if exists (
    select 1 from _edits e
    join public.order_items oi on oi.id = e.order_item_id
    join lateral (
      select coalesce(sum(ri.quantity), 0) as returned
        from public.return_items ri
        join public.returns rt on rt.id = ri.return_id and rt.status in ('ACCEPTED','COMPLETED')
       where ri.order_item_id = oi.id) r on true
    where e.quantity < r.returned)
  then
    raise exception 'BELOW_RETURNED_QUANTITY' using errcode = 'P0001';
  end if;

  insert into public.audit_log
    (entity_type, entity_id, action, field, old_value, new_value, changed_by, reason)
  select 'order', p_order::text, 'EDIT',
         oi.product_name_at_purchase,
         oi.quantity::text,
         case when e.quantity = 0 then 'ამოღებულია' else e.quantity::text end,
         p_by, btrim(p_reason)
    from _edits e join public.order_items oi on oi.id = e.order_item_id
   where e.quantity is distinct from oi.quantity;

  update public.order_items oi
     set quantity = e.quantity,
         line_total = oi.unit_price_at_purchase * e.quantity,
         status = case when e.quantity = 0 then 'REMOVED' else 'ACTIVE' end
    from _edits e
   where oi.id = e.order_item_id and e.quantity > 0;
  get diagnostics v_changed = row_count;

  -- a removed line keeps its quantity on record and simply stops counting
  update public.order_items oi
     set status = 'REMOVED'
    from _edits e
   where oi.id = e.order_item_id and e.quantity = 0;
  get diagnostics v_removed = row_count;

  -- ---- reservations follow the lines (§52 step 6) ----------------------
  update public.inventory_reservations res
     set status = 'RELEASED', released_at = now(),
         release_reason = 'შეკვეთიდან ამოღებულია: ' || btrim(p_reason)
    from public.order_items oi
   where res.order_item_id = oi.id and oi.order_id = p_order
     and oi.status = 'REMOVED' and res.status = 'ACTIVE';

  update public.inventory_reservations res
     set quantity = oi.quantity
    from public.order_items oi
   where res.order_item_id = oi.id and oi.order_id = p_order
     and oi.status = 'ACTIVE' and res.status = 'ACTIVE'
     and res.quantity <> oi.quantity;

  -- ---- added lines ----------------------------------------------------
  create temporary table _additions on commit drop as
  select
    btrim(x->>'sku') as sku,
    least(greatest(coalesce((x->>'quantity')::int, 1), 1), 99) as quantity
  from jsonb_array_elements(p_changes) x
  where nullif(x->>'sku', '') is not null;

  if exists (
    select 1 from _additions a
    left join public.products p on p.sku = a.sku and p.is_visible and p.is_active
    left join public.v_active_prices v on v.sku = a.sku
    where p.id is null or v.sku is null)
  then
    -- the same rule as checkout: no published price, no line
    raise exception 'ITEM_NOT_ORDERABLE' using errcode = 'P0001';
  end if;

  with inserted as (
    insert into public.order_items (
      order_id, product_id, apex_product_code, sku_at_purchase,
      product_name_at_purchase, quantity, unit_price_at_purchase, line_total)
    select p_order, p.id, p.apex_product_code, p.sku, p.name_ka,
           a.quantity, v.price, v.price * a.quantity
      from _additions a
      join public.products p on p.sku = a.sku
      join public.v_active_prices v on v.sku = a.sku
    returning id, product_id, quantity, product_name_at_purchase, line_total)
  select count(*) into v_added from inserted;

  insert into public.audit_log
    (entity_type, entity_id, action, field, new_value, changed_by, reason)
  select 'order', p_order::text, 'EDIT', oi.product_name_at_purchase,
         'დამატებულია × ' || oi.quantity, p_by, btrim(p_reason)
    from public.order_items oi
   where oi.order_id = p_order
     and oi.created_at > now() - interval '5 seconds'
     and oi.sku_at_purchase in (select sku from _additions);

  -- hold stock for the new lines where there is stock to hold
  insert into public.inventory_reservations
    (order_id, order_item_id, product_id, warehouse_id, quantity, status)
  select p_order, oi.id, oi.product_id, inv.warehouse_id, oi.quantity, 'ACTIVE'
    from public.order_items oi
    join lateral (
      select i.warehouse_id
        from public.inventory i
        join public.warehouses w on w.id = i.warehouse_id
       where i.product_id = oi.product_id and w.is_sellable_online and w.is_active
       order by i.apex_quantity desc
       limit 1
    ) inv on true
   where oi.order_id = p_order
     and oi.status = 'ACTIVE'
     and not exists (select 1 from public.inventory_reservations r
                      where r.order_item_id = oi.id and r.status in ('ACTIVE','PENDING_APEX_DEDUCTION'));

  perform public.recalculate_order(p_order);

  select total into v_after from public.orders where id = p_order;

  -- §25: the order is marked as modified so the queue shows it needs a look
  update public.orders set status = 'MODIFIED'
   where id = p_order and status in ('NEW', 'PENDING_APEX_CHECK',
         'CUSTOMER_CONTACT_REQUIRED', 'AWAITING_CUSTOMER_DECISION', 'MODIFIED');

  insert into public.audit_log
    (entity_type, entity_id, action, field, old_value, new_value, changed_by, reason)
  values ('order', p_order::text, 'EDIT', 'total', v_before::text, v_after::text,
          p_by, btrim(p_reason));

  return jsonb_build_object(
    'changed', v_changed, 'removed', v_removed, 'added', v_added,
    'total_before', v_before, 'total_after', v_after);
end;
$$;

-- ---------------------------------------------------------------------
-- §25 delivery details and notes
-- ---------------------------------------------------------------------
create or replace function public.edit_order_delivery(
  p_order uuid, p_fields jsonb, p_reason text, p_by text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_old public.orders%rowtype;
begin
  if length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'REASON_REQUIRED' using errcode = 'P0001';
  end if;

  select * into v_old from public.orders where id = p_order;
  if v_old.id is null then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;

  update public.orders set
    contact_name     = coalesce(nullif(btrim(p_fields->>'contact_name'), ''), contact_name),
    phone            = coalesce(nullif(btrim(p_fields->>'phone'), ''), phone),
    email            = coalesce(nullif(btrim(p_fields->>'email'), ''), email),
    delivery_city    = coalesce(nullif(btrim(p_fields->>'delivery_city'), ''), delivery_city),
    delivery_address = coalesce(nullif(btrim(p_fields->>'delivery_address'), ''), delivery_address),
    note             = coalesce(nullif(btrim(p_fields->>'note'), ''), note)
  where id = p_order;

  insert into public.audit_log
    (entity_type, entity_id, action, field, old_value, new_value, changed_by, reason)
  select 'order', p_order::text, 'EDIT', f.field, f.old_value, f.new_value, p_by, btrim(p_reason)
    from (values
      ('contact_name',     v_old.contact_name,     nullif(btrim(p_fields->>'contact_name'), '')),
      ('phone',            v_old.phone,            nullif(btrim(p_fields->>'phone'), '')),
      ('email',            v_old.email,            nullif(btrim(p_fields->>'email'), '')),
      ('delivery_city',    v_old.delivery_city,    nullif(btrim(p_fields->>'delivery_city'), '')),
      ('delivery_address', v_old.delivery_address, nullif(btrim(p_fields->>'delivery_address'), '')),
      ('note',             v_old.note,             nullif(btrim(p_fields->>'note'), ''))
    ) as f(field, old_value, new_value)
   where f.new_value is not null and f.new_value is distinct from f.old_value;

  -- a changed phone number is no longer the verified one
  if nullif(btrim(p_fields->>'phone'), '') is not null
     and btrim(p_fields->>'phone') is distinct from v_old.phone then
    update public.orders set phone_verified_at = null where id = p_order;
  end if;
end;
$$;

revoke all on function public.recalculate_order(uuid) from public, anon, authenticated;
revoke all on function public.edit_order_items(uuid, jsonb, text, text) from public, anon, authenticated;
revoke all on function public.edit_order_delivery(uuid, jsonb, text, text) from public, anon, authenticated;
