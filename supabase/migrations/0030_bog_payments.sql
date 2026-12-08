-- =====================================================================
-- 0030 — TAKING A CARD PAYMENT THROUGH BANK OF GEORGIA
-- Enza Home Georgia · §40
--
-- Until now `payments` only ever held what a person TYPED: the sales
-- team recorded, after the fact, that an order had been settled in cash
-- or on a card machine. `record_payment()` is built for exactly that —
-- it inserts a row already marked 'PAID'.
--
-- A gateway payment is the opposite shape. It exists BEFORE it is known
-- to be good: the customer is sent to the bank, and minutes later the
-- bank tells us what happened — possibly twice, possibly never. So it
-- needs its own two functions and, above all, its own IDEMPOTENCY.
--
-- 🔴 WHY A UNIQUE INDEX AND NOT APPLICATION CODE. BoG retries a callback
-- it believes was not acknowledged, and the same order is also read back
-- from `GET /receipt/{id}` when the callback is missed. Both paths settle
-- the same payment. Without a unique key on the bank's own order id, a
-- retried callback inserts a SECOND paid row and the order reads as paid
-- twice — which is not a display bug: `v_order_finance` sums payments,
-- and a refund would be computed against a total that was never taken.
--
-- `record_payment()` is deliberately left alone. It guards
-- PAYMENT_EXCEEDS_TOTAL, which is right for a human typing a number and
-- wrong here: a bank that re-sends a callback is not overpaying, it is
-- repeating itself, and that must be a no-op rather than an error.
-- =====================================================================

-- ---------------------------------------------------------------------
-- the bank's order id is the idempotency key
-- ---------------------------------------------------------------------
-- `provider_reference` already exists (0015) and already held the bank's
-- reference for hand-typed card payments, where duplicates were possible
-- and harmless. Scoping the index to the gateway providers keeps that
-- true for CASH while making it impossible for BOG/TBC.
create unique index if not exists payments_provider_reference_once
  on public.payments (provider, provider_reference)
  where provider_reference is not null and provider in ('BOG', 'TBC');

comment on index public.payments_provider_reference_once is
  'One payment row per gateway order. The bank may send the same callback more than once; the second one must change nothing.';

-- ---------------------------------------------------------------------
-- 1. the customer is about to be sent to the bank
-- ---------------------------------------------------------------------
create or replace function public.start_gateway_payment(
  p_order uuid, p_provider text, p_reference text, p_amount numeric)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id    uuid;
  v_total numeric;
begin
  if p_provider not in ('BOG', 'TBC') then
    raise exception 'PROVIDER_UNKNOWN' using errcode = 'P0001';
  end if;
  if length(btrim(coalesce(p_reference, ''))) = 0 then
    raise exception 'REFERENCE_REQUIRED' using errcode = 'P0001';
  end if;

  select total into v_total from public.orders where id = p_order;
  if v_total is null then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001';
  end if;
  /**
   * The amount sent to the bank is the ORDER's amount or nothing. If the
   * two ever disagree the customer is about to be charged a number this
   * shop did not compute, and that is worth refusing a sale over.
   */
  if p_amount is null or p_amount <> v_total then
    raise exception 'AMOUNT_MISMATCH' using errcode = 'P0001';
  end if;

  /**
   * 🔴 THE ONE WAY AN ORDER COULD BE PAID TWICE. The bank issues a fresh
   * order id per attempt, so an abandoned payment page leaves a harmless
   * PENDING row and retrying is normal and allowed. What must not happen
   * is a SECOND attempt once money has arrived: two completed pages
   * would be two real charges for one basket. The order's own paid state
   * is the guard, not the attempt count.
   */
  if exists (select 1 from public.orders
              where id = p_order and payment_status in ('PAID', 'REFUNDED', 'PARTIALLY_REFUNDED')) then
    raise exception 'ORDER_ALREADY_PAID' using errcode = 'P0001';
  end if;

  insert into public.payments
    (order_id, provider, amount, status, provider_reference, recorded_by)
  values (p_order, p_provider, p_amount, 'PENDING', btrim(p_reference), 'gateway')
  returning id into v_id;

  return v_id;
end;
$$;

comment on function public.start_gateway_payment(uuid, text, text, numeric) is
  'Records that a customer was sent to a payment gateway. The row is PENDING until the bank says otherwise.';

-- ---------------------------------------------------------------------
-- 2. the bank has told us what happened
-- ---------------------------------------------------------------------
create or replace function public.settle_gateway_payment(
  p_provider text, p_reference text, p_paid boolean,
  p_amount numeric, p_transaction_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_payment public.payments%rowtype;
  v_total   numeric;
  v_other   numeric;
begin
  select * into v_payment
    from public.payments
   where provider = p_provider and provider_reference = btrim(p_reference)
   for update;

  if v_payment.id is null then
    -- nothing was ever started under this reference: the callback is not
    -- about an order of ours, and inventing one would be worse than this
    raise exception 'PAYMENT_NOT_FOUND' using errcode = 'P0001';
  end if;

  /**
   * 🔴 THE REPEAT CASE, which is the normal case. A settled payment is
   * returned unchanged — not re-recorded, not raised as an error. The
   * bank retries until it gets a 200, so an error here would keep it
   * retrying for ever against a payment that is already correct.
   */
  if v_payment.status <> 'PENDING' then
    return jsonb_build_object(
      'order_id', v_payment.order_id, 'status', v_payment.status, 'changed', false);
  end if;

  select total into v_total from public.orders where id = v_payment.order_id;

  if p_paid then
    /**
     * 🔴 THE AMOUNT THE BANK CONFIRMS IS THE ONLY ONE THAT COUNTS, and it
     * has to match. Trusting the row we wrote before the redirect would
     * mark a 3,000 ₾ order paid on a 1 ₾ transfer.
     */
    if p_amount is null or p_amount <> v_payment.amount then
      update public.payments
         set status = 'FAILED',
             provider_transaction_id = nullif(btrim(p_transaction_id), '')
       where id = v_payment.id;
      update public.orders set payment_status = 'FAILED', updated_at = now()
       where id = v_payment.order_id;
      insert into public.audit_log
        (entity_type, entity_id, action, field, old_value, new_value, changed_by, reason)
      values ('order', v_payment.order_id::text, 'PAYMENT', 'payment_status', 'UNPAID', 'FAILED',
              'gateway', p_provider || ': ბანკმა ' || coalesce(p_amount::text, 'null') ||
              ' დაადასტურა, შეკვეთა ' || v_payment.amount::text || ' იყო');
      return jsonb_build_object(
        'order_id', v_payment.order_id, 'status', 'FAILED', 'changed', true,
        'reason', 'AMOUNT_MISMATCH');
    end if;

    update public.payments
       set status = 'PAID', paid_at = now(),
           provider_transaction_id = nullif(btrim(p_transaction_id), '')
     where id = v_payment.id;

    select coalesce(sum(amount), 0) into v_other
      from public.payments
     where order_id = v_payment.order_id and status = 'PAID';

    update public.orders
       set payment_status = case when v_other >= v_total then 'PAID' else 'UNPAID' end,
           updated_at = now()
     where id = v_payment.order_id;

    insert into public.audit_log
      (entity_type, entity_id, action, field, old_value, new_value, changed_by, reason)
    values ('order', v_payment.order_id::text, 'PAYMENT', 'payment_status', 'UNPAID',
            case when v_other >= v_total then 'PAID' else 'UNPAID' end,
            'gateway', p_provider || ' ონლაინ გადახდა');

    return jsonb_build_object(
      'order_id', v_payment.order_id, 'status', 'PAID', 'changed', true);
  end if;

  update public.payments
     set status = 'FAILED',
         provider_transaction_id = nullif(btrim(p_transaction_id), '')
   where id = v_payment.id;
  /**
   * A refused card does NOT cancel the order. The basket was real, the
   * stock is reserved, and the sales team can ring the customer — which
   * is the whole reason this shop takes orders it has not been paid for.
   */
  update public.orders set payment_status = 'FAILED', updated_at = now()
   where id = v_payment.order_id;

  insert into public.audit_log
    (entity_type, entity_id, action, field, old_value, new_value, changed_by, reason)
  values ('order', v_payment.order_id::text, 'PAYMENT', 'payment_status', 'UNPAID', 'FAILED',
          'gateway', p_provider || ': გადახდა არ შედგა');

  return jsonb_build_object(
    'order_id', v_payment.order_id, 'status', 'FAILED', 'changed', true);
end;
$$;

comment on function public.settle_gateway_payment(text, text, boolean, numeric, text) is
  'Applies the bank''s verdict once. Calling it again with the same reference changes nothing and does not raise.';

-- ---------------------------------------------------------------------
-- who may call these
-- ---------------------------------------------------------------------
-- Both are SECURITY DEFINER and both are called only by the server with
-- the service-role key. Nothing a browser holds may reach them: a payment
-- a customer can settle is not a payment.
revoke all on function public.start_gateway_payment(uuid, text, text, numeric) from public, anon, authenticated;
revoke all on function public.settle_gateway_payment(text, text, boolean, numeric, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. what the customer's own return page may know
-- ---------------------------------------------------------------------
-- The page the bank sends the customer back to has to say whether the
-- payment went through. It has no session — a guest may order — so the
-- only key available to it is the service role, and that key can read
-- every order in the shop.
--
-- 🔴 So the page does NOT get a SELECT. It gets this: one question, one
-- order, two facts. No name, no telephone, no address, no items, no
-- order id. Even with a stolen link the worst outcome is learning that
-- some order was paid and what it cost.
create or replace function public.order_payment_outcome(p_order_number text)
returns jsonb
language sql
security definer
stable
set search_path = public, pg_temp
as $$
  select jsonb_build_object('payment_status', o.payment_status, 'total', o.total)
    from public.orders o
   where o.order_number = btrim(p_order_number)
   limit 1;
$$;

comment on function public.order_payment_outcome(text) is
  'Two facts about one order, for the payment return page. Deliberately returns nothing that identifies a person.';

revoke all on function public.order_payment_outcome(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. the switch the OWNER controls
-- ---------------------------------------------------------------------
-- 🔴 WHY THIS IS A SETTING AND NOT AN ENVIRONMENT VARIABLE. It was an
-- env var first (`PAYMENT_PROVIDER`), and that was wrong twice over:
--
--   · the storefront is prerendered, so the root layout reads env at
--     BUILD time. Setting the variable in Vercel would have changed
--     nothing until the next deploy — measured: with the variable set,
--     the footer still said cash only;
--   · turning card payment on or off is an owner's decision about money,
--     made on an ordinary afternoon. It should not need a developer.
--
-- So the switch is a public setting, editable on /admin/promotions like
-- the delivery threshold, and saving it revalidates the layout — the
-- change is live at once. The CREDENTIALS stay in the environment,
-- where secrets belong, and both are required (`availability.ts`).
insert into public.website_settings (key, value, is_public, note) values
  ('payment.card_enabled', '0'::jsonb, true,
   'Offer card payment through Bank of Georgia at checkout: 1 on, 0 off. Off until the sandbox integration has been tested; it also stays off by itself if BOG_PUBLIC_KEY / BOG_SECRET_KEY are missing.')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------
-- 5. recovering a payment whose callback never arrived
-- ---------------------------------------------------------------------
-- 🔴 THE FAILURE MODE THIS EXISTS FOR. The callback is the bank talking
-- to our server, and it can be lost: a cold start, a deploy mid-payment,
-- a network blip, or — most likely of all during sandbox testing — a
-- callback URL the bank cannot reach. The customer has paid and the shop
-- records them as unpaid. BoG's own documentation says to resolve this by
-- asking for the payment's details, and that is what the return page
-- does when it finds an unpaid order: it needs the bank's reference for
-- this order, and nothing else.
--
-- Returns the reference ONLY while the payment is still PENDING. Once
-- settled there is nothing to recover, and handing out a bank reference
-- for a finished payment would be giving away more than the question
-- needs.
create or replace function public.pending_gateway_reference(
  p_order_number text, p_provider text)
returns text
language sql
security definer
stable
set search_path = public, pg_temp
as $$
  select p.provider_reference
    from public.payments p
    join public.orders o on o.id = p.order_id
   where o.order_number = btrim(p_order_number)
     and p.provider = p_provider
     and p.status = 'PENDING'
   order by p.created_at desc
   limit 1;
$$;

comment on function public.pending_gateway_reference(text, text) is
  'The bank reference of an order''s unsettled gateway payment, so a lost callback can be recovered. Nothing, once the payment is settled.';

revoke all on function public.pending_gateway_reference(text, text) from public, anon, authenticated;
