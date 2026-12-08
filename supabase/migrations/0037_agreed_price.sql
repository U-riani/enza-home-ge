-- =====================================================================
-- 0037 — THE AGREED PRICE ON AN ORDER LINE
-- Enza Home Georgia · owner's request, 2026-11-21
--
-- A consultant on the telephone settles at 90 ₾ for a sofa listed at 100.
-- Until now there was nowhere to record that: §25's editor can change a
-- quantity, remove a line or add one, and prices it from the published list
-- on purpose — „a replacement item offered at a price typed into a form is
-- exactly the unconfirmed figure this project has spent its life keeping
-- away from customers" (0016). That rule is kept. What this migration adds
-- is narrower and answerable: a price agreed WITH A NAMED CUSTOMER, ON ONE
-- LINE OF ONE ORDER, recorded beside the original rather than instead of it.
--
-- 🔴 THE ORIGINAL PRICE IS NEVER OVERWRITTEN. `unit_price_at_purchase` keeps
-- what the catalogue charged — §36's whole argument is that an old order must
-- not change when the catalogue does, and a discount that erases the price it
-- discounted leaves nobody able to say what was given away. The agreed figure
-- goes in its own column, and the difference is derivable at any time.
--
-- 🔴 AND THE LINE TOTAL IS CONSTRAINED, NOT TRUSTED. `order_item_line_total_follows_price`
-- states the invariant in the table: a line's total is its effective price
-- times its quantity, always. Four functions write `line_total` (checkout in
-- 0012/0013/0019, the editor in 0016) and a fifth now does; the constraint is
-- what makes it impossible for one of them to be updated and another missed,
-- which is the failure that would show up as an order whose lines do not add
-- up to its total. It also FORCED the fix below to `edit_order_items`.
--
-- 🔴 A RETURN IS PRICED AT WHAT WAS CHARGED. `record_return` (0015) priced a
-- returned line from `unit_price_at_purchase`, so a sofa sold at 90 and sent
-- back would have been refunded at 100 — the shop paying out money it never
-- took, on every negotiated line. Found by reading every money path that
-- touches the column rather than by trying it.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. the columns
-- ---------------------------------------------------------------------
alter table public.order_items
  add column if not exists agreed_unit_price   numeric(12,2),
  add column if not exists agreed_price_at     timestamptz,
  add column if not exists agreed_price_by     text,
  add column if not exists agreed_price_reason text;

comment on column public.order_items.agreed_unit_price is
  'The price agreed with this customer for this line, per unit. NULL means the published price applies. Never replaces unit_price_at_purchase.';
comment on column public.order_items.agreed_price_by is
  'The member of staff who agreed it — the audit_log holds the full trail, this is for the screen.';

alter table public.order_items
  drop constraint if exists order_item_agreed_price_positive;
alter table public.order_items
  add constraint order_item_agreed_price_positive
  check (agreed_unit_price is null or agreed_unit_price > 0);

-- all four move together: a price with nobody's name on it is not answerable,
-- and a name with no price is a row that lost its figure
alter table public.order_items
  drop constraint if exists order_item_agreed_price_attributed;
alter table public.order_items
  add constraint order_item_agreed_price_attributed
  check (
    (agreed_unit_price is null and agreed_price_at is null
      and agreed_price_by is null and agreed_price_reason is null)
    or (agreed_unit_price is not null and agreed_price_at is not null
      and length(btrim(coalesce(agreed_price_by, ''))) > 0
      and length(btrim(coalesce(agreed_price_reason, ''))) >= 3)
  );

/**
 * The invariant every writer of `line_total` has to satisfy.
 *
 * Validated against the existing rows rather than added `not valid`: every
 * line in the table was written by one of four statements, all of them
 * `price * quantity`, and `discount_at_purchase` has never been written by
 * anything (declared in 0012, always 0). If a row somewhere disagrees this
 * migration fails loudly on that row, which is the outcome worth having —
 * an order whose lines do not add up to its total is a thing to see, not to
 * paper over.
 */
alter table public.order_items
  drop constraint if exists order_item_line_total_follows_price;
alter table public.order_items
  add constraint order_item_line_total_follows_price
  check (line_total = coalesce(agreed_unit_price, unit_price_at_purchase) * quantity);

-- ---------------------------------------------------------------------
-- 2. what the screens and the export read
-- ---------------------------------------------------------------------
create or replace view public.v_order_items_priced
  with (security_invoker = true) as
select
  oi.id,
  oi.order_id,
  o.order_number,
  o.status                    as order_status,
  oi.sku_at_purchase,
  oi.product_name_at_purchase,
  oi.apex_product_code,
  oi.colour,
  oi.quantity,
  oi.unit_price_at_purchase   as original_unit_price,
  oi.agreed_unit_price,
  coalesce(oi.agreed_unit_price, oi.unit_price_at_purchase) as effective_unit_price,
  -- positive when the customer pays less, negative when more: the sign is the
  -- direction of the concession, which is what a report is looking for
  round((oi.unit_price_at_purchase
         - coalesce(oi.agreed_unit_price, oi.unit_price_at_purchase)) * oi.quantity, 2)
                              as discount_amount,
  case when oi.unit_price_at_purchase > 0 then
    round((oi.unit_price_at_purchase
           - coalesce(oi.agreed_unit_price, oi.unit_price_at_purchase))
          / oi.unit_price_at_purchase * 100, 2)
  end                         as discount_percent,
  oi.line_total,
  oi.status,
  oi.agreed_price_at,
  oi.agreed_price_by,
  oi.agreed_price_reason,
  oi.created_at
from public.order_items oi
join public.orders o on o.id = oi.order_id;

comment on view public.v_order_items_priced is
  'Order lines with the original price, the agreed price and the difference in ₾ and % (owner''s request, 2026-11-21). The export reads this so a negotiated line is visible without arithmetic in a spreadsheet.';

-- the per-line return position has to quote what was CHARGED, or the screen
-- offering a refund shows a figure the refund will not match
create or replace view public.v_order_item_returns
  with (security_invoker = true) as
select
  oi.id as order_item_id,
  oi.order_id,
  oi.sku_at_purchase,
  oi.product_name_at_purchase,
  oi.quantity                                                       as ordered_quantity,
  coalesce(sum(ri.quantity) filter (where rt.id is not null), 0)::int as returned_quantity,
  (oi.quantity - coalesce(sum(ri.quantity) filter (where rt.id is not null), 0))::int
                                                                    as returnable_quantity,
  coalesce(oi.agreed_unit_price, oi.unit_price_at_purchase)         as unit_price_at_purchase,
  oi.unit_price_at_purchase                                         as original_unit_price,
  oi.agreed_unit_price
from public.order_items oi
left join public.return_items ri on ri.order_item_id = oi.id
left join public.returns rt on rt.id = ri.return_id
                           and rt.status in ('ACCEPTED', 'COMPLETED')
where oi.status = 'ACTIVE'
group by oi.id;

comment on view public.v_order_item_returns is
  'Per-line return position (§41). Counts only ACCEPTED and COMPLETED returns. `unit_price_at_purchase` is the price actually charged — the agreed one where there is one (0037) — because a refund is bounded by what was taken; `original_unit_price` is the catalogue figure.';

-- ---------------------------------------------------------------------
-- 3. agreeing a price
-- ---------------------------------------------------------------------
create or replace function public.set_order_item_price(
  p_order uuid, p_item uuid, p_price numeric, p_reason text, p_by text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_status   text;
  v_before   numeric;
  v_after    numeric;
  v_item     public.order_items%rowtype;
  v_current  numeric;
  v_returned integer;
begin
  if length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'REASON_REQUIRED' using errcode = 'P0001';
  end if;

  -- 0, a negative figure and a cell that did not parse all arrive here as the
  -- same thing: not a price. Refused before anything is read.
  if p_price is null or p_price <= 0 then
    raise exception 'PRICE_INVALID' using errcode = 'P0001';
  end if;

  select status, total into v_status, v_before from public.orders where id = p_order;
  if v_status is null then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;

  -- the same gate as every other edit: once APEX holds the order, the ERP is
  -- the record and a price changed here would put the two quietly out of step
  if v_status in ('CREATED_IN_APEX', 'PROCESSING', 'COMPLETED', 'CANCELLED',
                  'REFUNDED', 'PARTIALLY_REFUNDED') then
    raise exception 'ORDER_LOCKED' using errcode = 'P0001';
  end if;

  select * into v_item from public.order_items
   where id = p_item and order_id = p_order;
  if v_item.id is null then
    raise exception 'ITEM_NOT_IN_ORDER' using errcode = 'P0001';
  end if;
  if v_item.status <> 'ACTIVE' then
    raise exception 'ITEM_NOT_ACTIVE' using errcode = 'P0001';
  end if;

  /**
   * A line that has already come back cannot be repriced.
   *
   * The refund was computed from the price at the time, so moving the price
   * afterwards would leave a refund that no longer matches any figure on the
   * order. The same reasoning as 0016's BELOW_RETURNED_QUANTITY.
   */
  select coalesce(sum(ri.quantity), 0) into v_returned
    from public.return_items ri
    join public.returns rt on rt.id = ri.return_id
                          and rt.status in ('ACCEPTED', 'COMPLETED')
   where ri.order_item_id = p_item;
  if v_returned > 0 then
    raise exception 'PRICE_LOCKED_BY_RETURN' using errcode = 'P0001';
  end if;

  v_current := coalesce(v_item.agreed_unit_price, v_item.unit_price_at_purchase);
  if round(p_price, 2) = round(v_current, 2) then
    raise exception 'NO_CHANGES' using errcode = 'P0001';
  end if;

  update public.order_items
     set agreed_unit_price   = round(p_price, 2),
         agreed_price_at     = now(),
         agreed_price_by     = p_by,
         agreed_price_reason = btrim(p_reason),
         line_total          = round(p_price, 2) * quantity
   where id = p_item;

  insert into public.audit_log
    (entity_type, entity_id, action, field, old_value, new_value, changed_by, reason)
  values ('order', p_order::text, 'PRICE',
          v_item.product_name_at_purchase || ' — შეთანხმებული ფასი',
          v_current::text, round(p_price, 2)::text, p_by, btrim(p_reason));

  perform public.recalculate_order(p_order);
  select total into v_after from public.orders where id = p_order;

  -- §25's rule, unchanged: a changed order goes back in the queue for a look
  update public.orders set status = 'MODIFIED'
   where id = p_order and status in ('NEW', 'PENDING_APEX_CHECK',
         'CUSTOMER_CONTACT_REQUIRED', 'AWAITING_CUSTOMER_DECISION', 'MODIFIED');

  insert into public.audit_log
    (entity_type, entity_id, action, field, old_value, new_value, changed_by, reason)
  values ('order', p_order::text, 'PRICE', 'total', v_before::text, v_after::text,
          p_by, btrim(p_reason));

  return jsonb_build_object(
    'original_unit_price', v_item.unit_price_at_purchase,
    'previous_unit_price', v_current,
    'agreed_unit_price',   round(p_price, 2),
    'quantity',            v_item.quantity,
    'line_total',          round(p_price, 2) * v_item.quantity,
    'total_before',        v_before,
    'total_after',         v_after);
end;
$$;

-- ---------------------------------------------------------------------
-- 4. putting it back
-- ---------------------------------------------------------------------
create or replace function public.clear_order_item_price(
  p_order uuid, p_item uuid, p_reason text, p_by text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_status   text;
  v_before   numeric;
  v_after    numeric;
  v_item     public.order_items%rowtype;
  v_returned integer;
begin
  if length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'REASON_REQUIRED' using errcode = 'P0001';
  end if;

  select status, total into v_status, v_before from public.orders where id = p_order;
  if v_status is null then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_status in ('CREATED_IN_APEX', 'PROCESSING', 'COMPLETED', 'CANCELLED',
                  'REFUNDED', 'PARTIALLY_REFUNDED') then
    raise exception 'ORDER_LOCKED' using errcode = 'P0001';
  end if;

  select * into v_item from public.order_items
   where id = p_item and order_id = p_order;
  if v_item.id is null then
    raise exception 'ITEM_NOT_IN_ORDER' using errcode = 'P0001';
  end if;
  if v_item.agreed_unit_price is null then
    raise exception 'NO_AGREED_PRICE' using errcode = 'P0001';
  end if;

  select coalesce(sum(ri.quantity), 0) into v_returned
    from public.return_items ri
    join public.returns rt on rt.id = ri.return_id
                          and rt.status in ('ACCEPTED', 'COMPLETED')
   where ri.order_item_id = p_item;
  if v_returned > 0 then
    raise exception 'PRICE_LOCKED_BY_RETURN' using errcode = 'P0001';
  end if;

  update public.order_items
     set agreed_unit_price   = null,
         agreed_price_at     = null,
         agreed_price_by     = null,
         agreed_price_reason = null,
         line_total          = unit_price_at_purchase * quantity
   where id = p_item;

  insert into public.audit_log
    (entity_type, entity_id, action, field, old_value, new_value, changed_by, reason)
  values ('order', p_order::text, 'PRICE',
          v_item.product_name_at_purchase || ' — ფასი აღდგა საწყისზე',
          v_item.agreed_unit_price::text, v_item.unit_price_at_purchase::text,
          p_by, btrim(p_reason));

  perform public.recalculate_order(p_order);
  select total into v_after from public.orders where id = p_order;

  update public.orders set status = 'MODIFIED'
   where id = p_order and status in ('NEW', 'PENDING_APEX_CHECK',
         'CUSTOMER_CONTACT_REQUIRED', 'AWAITING_CUSTOMER_DECISION', 'MODIFIED');

  insert into public.audit_log
    (entity_type, entity_id, action, field, old_value, new_value, changed_by, reason)
  values ('order', p_order::text, 'PRICE', 'total', v_before::text, v_after::text,
          p_by, btrim(p_reason));

  return jsonb_build_object(
    'original_unit_price', v_item.unit_price_at_purchase,
    'previous_unit_price', v_item.agreed_unit_price,
    'agreed_unit_price',   null,
    'quantity',            v_item.quantity,
    'line_total',          v_item.unit_price_at_purchase * v_item.quantity,
    'total_before',        v_before,
    'total_after',         v_after);
end;
$$;

-- ---------------------------------------------------------------------
-- 5. the two functions that priced a line from the catalogue figure
-- ---------------------------------------------------------------------

/**
 * 0016's editor reset `line_total` to `unit_price_at_purchase * quantity`.
 *
 * 🔴 WITHOUT THIS FIX, CHANGING A QUANTITY WOULD HAVE THROWN AWAY THE AGREED
 * PRICE — quietly, because the agreed columns would have stayed filled while
 * the money went back to the catalogue figure. With the new constraint it
 * would instead refuse the whole edit. Either way the quantity field and the
 * price field could not both work; this is the one line that makes them.
 */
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

  if v_status in ('CREATED_IN_APEX', 'PROCESSING', 'COMPLETED', 'CANCELLED',
                  'REFUNDED', 'PARTIALLY_REFUNDED') then
    raise exception 'ORDER_LOCKED' using errcode = 'P0001';
  end if;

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

  -- the one changed line: the agreed price survives a quantity change
  update public.order_items oi
     set quantity = e.quantity,
         line_total = coalesce(oi.agreed_unit_price, oi.unit_price_at_purchase) * e.quantity,
         status = case when e.quantity = 0 then 'REMOVED' else 'ACTIVE' end
    from _edits e
   where oi.id = e.order_item_id and e.quantity > 0;
  get diagnostics v_changed = row_count;

  update public.order_items oi
     set status = 'REMOVED'
    from _edits e
   where oi.id = e.order_item_id and e.quantity = 0;
  get diagnostics v_removed = row_count;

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

/**
 * 0015's `record_return` priced a returned line from the catalogue figure.
 *
 * 🔴 ITS BODY IS COPIED FROM 0015 VERBATIM apart from the two price
 * expressions. The first attempt at this section was written from memory,
 * under the name `create_return` — which does not exist in this schema, so it
 * would have created a second, unused function and left the real one still
 * over-refunding. `tests/agreed-price.test.ts` reads both migrations and fails
 * if this copy ever diverges from 0015 by more than those expressions.
 *
 * 🔴 THE MONEY BUG THIS MIGRATION HAD TO FIX BEFORE IT COULD SHIP. A line sold
 * at 90 and returned would have entered `return_items` at 100, and
 * `v_order_refundable` bounds a refund by `sum(return_items.line_total)` — so
 * the shop would have refunded 10 ₾ it never took, on every negotiated line.
 * Only the two price expressions change; the rest is 0015's function verbatim.
 */
create or replace function public.record_return(
  p_order uuid, p_items jsonb, p_reason text, p_by text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_return uuid;
  v_bad    integer;
begin
  if length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'REASON_REQUIRED' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'NO_ITEMS' using errcode = 'P0001';
  end if;

  create temporary table _wanted on commit drop as
  select
    (x->>'order_item_id')::uuid as order_item_id,
    greatest(coalesce((x->>'quantity')::int, 0), 0) as quantity
  from jsonb_array_elements(p_items) x
  where coalesce((x->>'quantity')::int, 0) > 0;

  -- more than was bought, or a line from somebody else's order
  select count(*) into v_bad
    from _wanted w
    left join public.v_order_item_returns v
      on v.order_item_id = w.order_item_id and v.order_id = p_order
   where v.order_item_id is null or w.quantity > v.returnable_quantity;

  if v_bad > 0 then
    raise exception 'RETURN_EXCEEDS_ORDERED' using errcode = 'P0001';
  end if;

  insert into public.returns (order_id, reason, processed_by)
  values (p_order, btrim(p_reason), p_by)
  returning id into v_return;

  -- what was CHARGED, not what the catalogue said: the agreed price where
  -- the consultant settled one (0037), otherwise the published figure
  insert into public.return_items (return_id, order_item_id, quantity, unit_price, line_total)
  select v_return, w.order_item_id, w.quantity,
         coalesce(oi.agreed_unit_price, oi.unit_price_at_purchase),
         coalesce(oi.agreed_unit_price, oi.unit_price_at_purchase) * w.quantity
    from _wanted w
    join public.order_items oi on oi.id = w.order_item_id;

  insert into public.audit_log
    (entity_type, entity_id, action, field, new_value, changed_by, reason)
  values ('order', p_order::text, 'RETURN', 'returned',
          (select sum(quantity)::text from _wanted), p_by, btrim(p_reason));

  return v_return;
end;
$$;

-- ---------------------------------------------------------------------
-- 6. nobody reaches these but the service role, as with every other one
-- ---------------------------------------------------------------------
revoke all on function public.set_order_item_price(uuid, uuid, numeric, text, text)
  from public, anon, authenticated;
revoke all on function public.clear_order_item_price(uuid, uuid, text, text)
  from public, anon, authenticated;
revoke all on function public.edit_order_items(uuid, jsonb, text, text)
  from public, anon, authenticated;
revoke all on function public.record_return(uuid, jsonb, text, text)
  from public, anon, authenticated;
