-- =====================================================================
-- 0006 — SALES REQUESTS
-- Enza Home Georgia · Step 0 of the specification gap
--
-- Until now the order-request form wrote to the VISITOR'S OWN localStorage
-- and returned an invented reference number. The customer saw "request
-- received"; the owner received nothing. This is where those requests go.
--
-- Named `special_order_requests` after §30 of the specification, and it
-- covers every request the storefront can produce today:
--
--     PRODUCT  one product — an order request, or a price enquiry for a
--              product with no published price, or an out-of-stock request
--     CART     a whole basket the customer asked to be contacted about
--
-- `items` carries a SNAPSHOT of what was requested — name, sku, quantity,
-- price as shown. §36 of the specification requires that for orders and the
-- same reasoning applies here: what the customer saw must stay readable
-- after the catalogue or the price list changes.
--
-- SECURITY. This table holds customer phone numbers. The website's anon key
-- is public by definition, so that key may INSERT and nothing else — there
-- is deliberately no SELECT policy. Reading requests needs the service role,
-- which only ever runs on the server, behind the admin password.
-- =====================================================================

create table public.special_order_requests (
  id          uuid primary key default gen_random_uuid(),

  -- what the customer is told; generated server-side, never read back
  reference   text        not null unique,

  kind        text        not null default 'PRODUCT',
  status      text        not null default 'NEW',

  -- set for a single-product request; null for a basket
  product_id  uuid        references public.products(id) on delete set null,

  /** [{ sku, name, quantity, color, unitPrice, url }] as the customer saw it */
  items       jsonb       not null,

  full_name   text        not null,
  phone       text        not null,
  email       text,
  comment     text,

  -- §5 of the specification requires phone verification. There is no OTP
  -- yet, so this stays null rather than claiming a verification that never
  -- happened.
  phone_verified_at timestamptz,

  -- what the storefront was showing at the moment of the request
  availability_state text,
  lead_time          text,
  price_known        boolean not null default false,
  total_price        numeric(12,2),
  source_url         text,

  -- filled by the sales team
  assigned_to   text,
  sales_comment text,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint sales_request_kind   check (kind in ('PRODUCT', 'CART')),
  constraint sales_request_status check (status in (
    'NEW', 'CONTACTED', 'CUSTOMER_INTERESTED', 'ORDERED_FROM_VENDOR',
    'ARRIVED', 'COMPLETED', 'CANCELLED'
  )),
  -- a request nobody can be called back on is not a request
  constraint sales_request_has_name  check (length(btrim(full_name)) between 2 and 120),
  constraint sales_request_has_phone check (length(btrim(phone)) between 5 and 32),
  constraint sales_request_email_len check (email is null or length(email) <= 160),
  constraint sales_request_comment_len check (comment is null or length(comment) <= 2000),
  constraint sales_request_items     check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 50),
  constraint sales_request_total     check (total_price is null or total_price >= 0)
);

comment on table public.special_order_requests is
  'Customer callback requests from the storefront. Insert-only for the public key; reading requires the service role.';
comment on column public.special_order_requests.items is
  'Snapshot of what was requested, as the customer saw it. Never recomputed from the catalogue.';
comment on column public.special_order_requests.phone_verified_at is
  'Null until phone OTP (specification §5) exists. Never set without a real verification.';

create index sales_requests_status_idx  on public.special_order_requests (status, created_at desc);
create index sales_requests_created_idx on public.special_order_requests (created_at desc);

-- ---------------------------------------------------------------------
-- updated_at maintenance
-- ---------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger special_order_requests_touch
  before update on public.special_order_requests
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------
-- RLS — the public key may post a request and read nothing at all
-- ---------------------------------------------------------------------
alter table public.special_order_requests enable row level security;

create policy sales_requests_public_insert
  on public.special_order_requests for insert
  to anon, authenticated
  with check (
    status = 'NEW'
    and assigned_to is null
    and sales_comment is null
    -- a public caller cannot claim a phone has been verified
    and phone_verified_at is null
  );
