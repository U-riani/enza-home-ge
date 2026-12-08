-- =====================================================================
-- 0015 — PAYMENTS, RETURNS AND REFUNDS
-- Enza Home Georgia · specification §40, §41, §42, §43, §44
--
-- Returns and refunds work PER ITEM AND QUANTITY (§41), not per order: the
-- specification's own example is a customer who keeps a sofa and a table and
-- sends back one lamp.
--
-- TWO INDEPENDENT THINGS CREATE A DEBT TO THE CUSTOMER, and conflating them
-- is how a shop refunds twice or not at all:
--
--   1. The order was REDUCED after payment (§42) — they paid 3 200, the
--      final order is 2 700, so 500 is owed whatever happens to the goods.
--   2. Goods were RETURNED (§41) — the order total is untouched, but the
--      value of what came back is owed.
--
-- `v_order_settlement` adds both, subtracts what has actually been refunded,
-- and reports the outstanding amount. Nothing stores that figure: a stored
-- balance is the one that drifts.
--
-- Cash is a payment method like any other (§43): the courier collects, an
-- admin records it, and a cash refund is recorded the same way. Without a
-- payment row there is nothing a refund can be measured against.
-- =====================================================================

-- ---------------------------------------------------------------------
-- §40 payments
-- ---------------------------------------------------------------------
create table public.payments (
  id        uuid primary key default gen_random_uuid(),
  order_id  uuid not null references public.orders(id) on delete cascade,

  provider  text not null,
  provider_transaction_id text,
  provider_reference      text,

  amount    numeric(12,2) not null,
  currency  text not null default 'GEL',
  status    text not null default 'PAID',
  paid_at   timestamptz,
  recorded_by text,
  created_at timestamptz not null default now(),

  constraint payment_provider_known check (provider in ('CASH', 'TBC', 'BOG')),
  constraint payment_status_known check (status in ('PENDING', 'PAID', 'FAILED', 'VOID')),
  constraint payment_amount_positive check (amount > 0),
  constraint payment_currency_gel check (currency = 'GEL')
);

comment on table public.payments is
  'Money received (§40). Cash is recorded here too — a refund needs something to be measured against.';

create index payments_order_idx on public.payments (order_id);

-- ---------------------------------------------------------------------
-- §41 returns, per item and quantity
-- ---------------------------------------------------------------------
create table public.returns (
  id        uuid primary key default gen_random_uuid(),
  order_id  uuid not null references public.orders(id) on delete cascade,
  status    text not null default 'ACCEPTED',
  reason    text not null,
  processed_by text,
  created_at timestamptz not null default now(),

  constraint return_status_known check (status in ('ACCEPTED', 'REJECTED', 'COMPLETED')),
  constraint return_reason_given check (length(btrim(reason)) >= 3)
);

create table public.return_items (
  id        uuid primary key default gen_random_uuid(),
  return_id uuid not null references public.returns(id) on delete cascade,
  order_item_id uuid not null references public.order_items(id) on delete cascade,
  quantity  integer not null,
  /** copied from the order line: what was paid for this unit, not today's price */
  unit_price numeric(12,2) not null,
  line_total numeric(12,2) not null,

  constraint return_item_quantity_positive check (quantity > 0)
);

comment on table public.return_items is
  'What came back, valued at the price the customer actually paid (§36) — never at a later catalogue price.';

create index returns_order_idx on public.returns (order_id);
create index return_items_return_idx on public.return_items (return_id);
create index return_items_order_item_idx on public.return_items (order_item_id);

-- ---------------------------------------------------------------------
-- §44 refunds
-- ---------------------------------------------------------------------
create table public.refunds (
  id        uuid primary key default gen_random_uuid(),
  order_id  uuid not null references public.orders(id) on delete cascade,
  payment_id uuid references public.payments(id) on delete set null,
  return_id  uuid references public.returns(id) on delete set null,

  amount    numeric(12,2) not null,
  method    text not null,
  reason    text not null,
  status    text not null default 'COMPLETED',
  provider_refund_id text,
  processed_by text,
  created_at timestamptz not null default now(),

  constraint refund_amount_positive check (amount > 0),
  constraint refund_method_known check (method in ('CASH', 'TBC', 'BOG')),
  constraint refund_status_known check (status in ('PENDING', 'COMPLETED', 'FAILED')),
  constraint refund_reason_given check (length(btrim(reason)) >= 3)
);

comment on table public.refunds is
  'Money given back (§44). A cash refund is recorded by hand (§43); a card refund will carry the provider id.';

create index refunds_order_idx on public.refunds (order_id);

alter table public.payments     enable row level security;
alter table public.returns      enable row level security;
alter table public.return_items enable row level security;
alter table public.refunds      enable row level security;
-- admin-only: no policy at all, so only the service role sees any of it

-- ---------------------------------------------------------------------
-- §42 the five figures the admin panel must show
-- ---------------------------------------------------------------------
create or replace view public.v_order_settlement
  with (security_invoker = true) as
select
  o.id as order_id,
  o.order_number,
  o.total                                   as final_order_total,
  coalesce(p.paid, 0)                       as originally_paid,
  coalesce(r.returned_value, 0)             as returned_value,
  -- a reduced order owes the difference; returned goods owe their own value
  greatest(coalesce(p.paid, 0) - o.total, 0) + coalesce(r.returned_value, 0)
                                            as refund_required,
  coalesce(f.refunded, 0)                   as refunded_amount,
  greatest(
    greatest(coalesce(p.paid, 0) - o.total, 0) + coalesce(r.returned_value, 0)
      - coalesce(f.refunded, 0), 0)         as outstanding_refund
from public.orders o
left join lateral (
  select sum(amount) as paid from public.payments
   where order_id = o.id and status = 'PAID') p on true
left join lateral (
  select sum(ri.line_total) as returned_value
    from public.returns rt
    join public.return_items ri on ri.return_id = rt.id
   where rt.order_id = o.id and rt.status in ('ACCEPTED', 'COMPLETED')) r on true
left join lateral (
  select sum(amount) as refunded from public.refunds
   where order_id = o.id and status = 'COMPLETED') f on true;

comment on view public.v_order_settlement is
  'Originally paid / final total / refund required / refunded / outstanding (§42). Derived, never stored.';

/** How much of each line is still with the customer (§41). */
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
group by oi.id;

-- ---------------------------------------------------------------------
-- recording a payment (§40, §43)
-- ---------------------------------------------------------------------
create or replace function public.record_payment(
  p_order uuid, p_method text, p_amount numeric, p_reference text, p_by text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
  v_total numeric;
  v_paid  numeric;
begin
  select total into v_total from public.orders where id = p_order;
  if v_total is null then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'AMOUNT_INVALID' using errcode = 'P0001';
  end if;

  select coalesce(sum(amount), 0) into v_paid
    from public.payments where order_id = p_order and status = 'PAID';

  -- taking more than the order is worth is a mistake, not a feature
  if v_paid + p_amount > v_total then
    raise exception 'PAYMENT_EXCEEDS_TOTAL' using errcode = 'P0001';
  end if;

  insert into public.payments
    (order_id, provider, amount, status, paid_at, provider_reference, recorded_by)
  values (p_order, p_method, p_amount, 'PAID', now(), nullif(btrim(p_reference), ''), p_by)
  returning id into v_id;

  update public.orders
     set payment_status = case when v_paid + p_amount >= v_total then 'PAID' else 'UNPAID' end
   where id = p_order;

  insert into public.audit_log
    (entity_type, entity_id, action, field, old_value, new_value, changed_by, reason)
  values ('order', p_order::text, 'PAYMENT', 'payment_status', v_paid::text,
          (v_paid + p_amount)::text, p_by, p_method || ' გადახდა');

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------
-- recording a return (§41)
-- ---------------------------------------------------------------------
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

  insert into public.return_items (return_id, order_item_id, quantity, unit_price, line_total)
  select v_return, w.order_item_id, w.quantity,
         oi.unit_price_at_purchase, oi.unit_price_at_purchase * w.quantity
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
-- recording a refund (§42, §43, §44)
-- ---------------------------------------------------------------------
create or replace function public.record_refund(
  p_order uuid, p_amount numeric, p_method text, p_reason text, p_by text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
  v_outstanding numeric;
  v_paid numeric;
  v_refunded numeric;
  v_payment uuid;
begin
  if length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'REASON_REQUIRED' using errcode = 'P0001';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'AMOUNT_INVALID' using errcode = 'P0001';
  end if;

  select outstanding_refund into v_outstanding
    from public.v_order_settlement where order_id = p_order;
  if v_outstanding is null then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;

  -- refunding more than is owed is almost always a typo; the admin can
  -- register the return or reduce the order first and then refund
  if p_amount > v_outstanding then
    raise exception 'REFUND_EXCEEDS_OUTSTANDING' using errcode = 'P0001';
  end if;

  select id into v_payment from public.payments
   where order_id = p_order and status = 'PAID' order by created_at limit 1;

  insert into public.refunds
    (order_id, payment_id, amount, method, reason, status, processed_by)
  values (p_order, v_payment, p_amount, p_method, btrim(p_reason), 'COMPLETED', p_by)
  returning id into v_id;

  select coalesce(sum(amount), 0) into v_paid
    from public.payments where order_id = p_order and status = 'PAID';
  select coalesce(sum(amount), 0) into v_refunded
    from public.refunds where order_id = p_order and status = 'COMPLETED';

  update public.orders
     set payment_status = case
           when v_paid = 0 then payment_status
           when v_refunded >= v_paid then 'REFUNDED'
           else 'PARTIALLY_REFUNDED' end
   where id = p_order;

  insert into public.audit_log
    (entity_type, entity_id, action, field, old_value, new_value, changed_by, reason)
  values ('order', p_order::text, 'REFUND', 'refunded_amount',
          (v_refunded - p_amount)::text, v_refunded::text, p_by,
          p_method || ' — ' || btrim(p_reason));

  return v_id;
end;
$$;

revoke all on function public.record_payment(uuid, text, numeric, text, text) from public, anon, authenticated;
revoke all on function public.record_return(uuid, jsonb, text, text)          from public, anon, authenticated;
revoke all on function public.record_refund(uuid, numeric, text, text, text)  from public, anon, authenticated;
