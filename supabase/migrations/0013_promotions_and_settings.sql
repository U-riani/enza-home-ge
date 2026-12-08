-- =====================================================================
-- 0013 — PROMOTIONS AND WEBSITE SETTINGS
-- Enza Home Georgia · specification §6, §46
--
-- §6 is explicit: the registration promotion "must not be hard-coded". It
-- is, in three places. So is the free-delivery rule — in SEVEN, and two of
-- them decide money:
--
--     cart page            2000 / 60      (what the customer is shown)
--     checkout modal       2000 / 60      (what the customer agrees to)
--     place_order()        2000 / 60      (what is actually charged)
--     product tabs, buy box, listing copy, support FAQ   (prose)
--
-- Three copies of a figure that must agree is a promise waiting to be
-- broken: change the threshold for a campaign and the site will quote one
-- number, the order will carry another, and nobody will notice until a
-- customer does. One row, read everywhere.
-- =====================================================================

create table public.website_settings (
  key        text primary key,
  value      jsonb not null,
  /** only public settings are readable with the anonymous key */
  is_public  boolean not null default false,
  note       text,
  updated_by text,
  updated_at timestamptz not null default now()
);

comment on table public.website_settings is
  'Configuration the shop owner controls. Keys are namespaced; `is_public` decides whether the storefront may read one with the public key.';

create trigger website_settings_touch
  before update on public.website_settings
  for each row execute function public.touch_updated_at();

insert into public.website_settings (key, value, is_public, note) values
  ('delivery.free_over', '2000'::jsonb, true,
   'Order total from which delivery and assembly are free (GEL).'),
  ('delivery.fee', '60'::jsonb, true,
   'Delivery charge below the free threshold (GEL).')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------
-- §6 the promotion
-- ---------------------------------------------------------------------
create table public.promotions (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique,
  title_ka    text not null,
  body_ka     text,
  /** the number the copy quotes; either a percentage or an amount, not both */
  discount_percent integer,
  discount_amount  numeric(12,2),

  is_active   boolean not null default false,
  starts_at   timestamptz,
  ends_at     timestamptz,
  /** where the storefront may show it: 'account', 'home', 'product' */
  placements  text[] not null default '{}'::text[],

  created_by  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),

  constraint promotion_title_given check (length(btrim(title_ka)) between 2 and 200),
  constraint promotion_percent_range check (discount_percent is null or (discount_percent between 1 and 90)),
  constraint promotion_amount_positive check (discount_amount is null or discount_amount > 0),
  -- a promotion that claims both a percentage and an amount says two
  -- different things to the same customer
  constraint promotion_one_kind_of_discount check (
    not (discount_percent is not null and discount_amount is not null)),
  constraint promotion_window_ordered check (
    starts_at is null or ends_at is null or ends_at > starts_at)
);

comment on table public.promotions is
  'Configurable campaigns (§6). The storefront reads the active one; nothing about it is written in the page source.';

create trigger promotions_touch
  before update on public.promotions
  for each row execute function public.touch_updated_at();

create index promotions_active_idx on public.promotions (is_active, starts_at, ends_at);

-- the campaign the site has been quoting in hard-coded text, now a row
insert into public.promotions (code, title_ka, body_ka, discount_amount, is_active, placements, created_by)
values (
  'new-member',
  'ახალი მომხმარებლის კამპანია',
  'დარეგისტრირდით ენზა ჰოუმ საქართველოზე და მიიღეთ ფასდაკლება პირველივე ონლაინ შენაძენზე.',
  100, true, '{account,home,product}', 'migration 0013')
on conflict (code) do nothing;

-- ---------------------------------------------------------------------
-- what the storefront may read
-- ---------------------------------------------------------------------
create or replace view public.v_active_promotions
  with (security_invoker = true) as
select code, title_ka, body_ka, discount_percent, discount_amount, placements
from public.promotions
where is_active
  and (starts_at is null or starts_at <= now())
  and (ends_at   is null or ends_at   >= now());

comment on view public.v_active_promotions is
  'Promotions that are live right now. A campaign outside its window simply is not here.';

create or replace view public.v_public_settings
  with (security_invoker = true) as
select key, value from public.website_settings where is_public;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.website_settings enable row level security;
alter table public.promotions       enable row level security;

create policy settings_public_read on public.website_settings
  for select to anon, authenticated using (is_public);

-- a campaign is readable exactly while it is running; a draft or an expired
-- one is invisible to the storefront, not merely unrendered by it
create policy promotions_public_read on public.promotions
  for select to anon, authenticated
  using (is_active
         and (starts_at is null or starts_at <= now())
         and (ends_at   is null or ends_at   >= now()));

-- ---------------------------------------------------------------------
-- the delivery rule, read by the one function that charges for it
-- ---------------------------------------------------------------------
create or replace function public.delivery_rule()
returns record
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    coalesce((select (value #>> '{}')::numeric from public.website_settings
               where key = 'delivery.free_over'), 2000) as free_over,
    coalesce((select (value #>> '{}')::numeric from public.website_settings
               where key = 'delivery.fee'), 60) as fee;
$$;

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

-- ---------------------------------------------------------------------
-- admin writes, with history (§6 "optional promotion history", §39)
-- ---------------------------------------------------------------------
create or replace function public.save_promotion(p jsonb, p_by text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid := nullif(p->>'id', '')::uuid;
  v_old public.promotions%rowtype;
begin
  if v_id is not null then
    select * into v_old from public.promotions where id = v_id;
  end if;

  if v_old.id is null then
    insert into public.promotions
      (code, title_ka, body_ka, discount_percent, discount_amount,
       is_active, starts_at, ends_at, placements, created_by)
    values (
      coalesce(nullif(btrim(p->>'code'), ''), 'promo-' || substr(gen_random_uuid()::text, 1, 8)),
      btrim(p->>'title_ka'),
      nullif(btrim(p->>'body_ka'), ''),
      nullif(p->>'discount_percent', '')::int,
      nullif(p->>'discount_amount', '')::numeric,
      coalesce((p->>'is_active')::boolean, false),
      nullif(p->>'starts_at', '')::timestamptz,
      nullif(p->>'ends_at', '')::timestamptz,
      coalesce((select array_agg(value::text) from jsonb_array_elements_text(p->'placements') value), '{}'),
      p_by)
    returning id into v_id;

    insert into public.audit_log (entity_type, entity_id, action, field, new_value, changed_by, reason)
    values ('promotion', v_id::text, 'CREATE', 'title_ka', btrim(p->>'title_ka'), p_by, 'promotion created');
  else
    update public.promotions set
      title_ka = btrim(p->>'title_ka'),
      body_ka = nullif(btrim(p->>'body_ka'), ''),
      discount_percent = nullif(p->>'discount_percent', '')::int,
      discount_amount  = nullif(p->>'discount_amount', '')::numeric,
      is_active = coalesce((p->>'is_active')::boolean, false),
      starts_at = nullif(p->>'starts_at', '')::timestamptz,
      ends_at   = nullif(p->>'ends_at', '')::timestamptz,
      placements = coalesce(
        (select array_agg(value::text) from jsonb_array_elements_text(p->'placements') value), '{}')
     where id = v_id;

    insert into public.audit_log (entity_type, entity_id, action, field, old_value, new_value, changed_by, reason)
    select 'promotion', v_id::text, 'UPDATE', f.field, f.old_value, f.new_value, p_by, 'promotion edited'
      from (values
        ('title_ka', v_old.title_ka, btrim(p->>'title_ka')),
        ('is_active', v_old.is_active::text, coalesce(p->>'is_active', 'false')),
        ('discount_amount', v_old.discount_amount::text, nullif(p->>'discount_amount', '')),
        ('discount_percent', v_old.discount_percent::text, nullif(p->>'discount_percent', ''))
      ) as f(field, old_value, new_value)
     where f.new_value is distinct from f.old_value;
  end if;

  return v_id;
end;
$$;

create or replace function public.set_website_setting(p_key text, p_value jsonb, p_by text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_old jsonb;
begin
  select value into v_old from public.website_settings where key = p_key;
  if v_old is null then
    raise exception 'UNKNOWN_SETTING' using errcode = 'P0001';
  end if;

  update public.website_settings
     set value = p_value, updated_by = p_by
   where key = p_key;

  insert into public.audit_log
    (entity_type, entity_id, action, field, old_value, new_value, changed_by, reason)
  values ('setting', p_key, 'UPDATE', p_key, v_old #>> '{}', p_value #>> '{}', p_by,
          'website setting changed');
end;
$$;

revoke all on function public.save_promotion(jsonb, text) from public, anon, authenticated;
revoke all on function public.set_website_setting(text, jsonb, text) from public, anon, authenticated;
